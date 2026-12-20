// Obrolan suara: setiap pasang pemain tersambung langsung (WebRTC), pesan penyambung lewat server room.
// Server perantara (TURN) untuk jaringan yang memblokir sambungan langsung dikirim server room kalau sudah diisi (lihat Code.js).
var ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
var volSuara = 1; // volume suara teman, 0 sampai 1
var suara = null; // { sid, kode, bisu, dengar, trek (mikrofon, kosong sebelum diizinkan), anggota, peer: {sid: {pc, audio, id, batas}}, gagal: {sid: n}, antre: [] }

function acakHex() { return Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function tersambung(sid) { return !!suara.peer[sid] && suara.peer[sid].pc.connectionState === 'connected'; }

// Speaker menyala sejak masuk room, jadi semua langsung bisa mendengar. Mikrofon punya tombol sendiri.
function masukSuara() {
  if (!window.RTCPeerConnection) return;
  suara = { sid: acakHex(), kode: S.kode, bisu: true, dengar: true, trek: null, anggota: [], peer: {}, gagal: {}, antre: [] };
  gambarSuara();
  tarikSuara();
}

function tombolSpeaker() {
  if (!suara) return pesan('Browser ini tidak mendukung suara. Buka link di Chrome atau Safari.');
  suara.dengar = !suara.dengar;
  Object.keys(suara.peer).forEach(function (sid) { if (suara.peer[sid].audio) suara.peer[sid].audio.muted = !suara.dengar; });
  gambarSuara();
}

function tombolMik() {
  if (!suara || !navigator.mediaDevices) return pesan('Browser ini tidak mendukung suara. Buka link di Chrome atau Safari.');
  var ini = suara;
  if (ini.trek) {
    ini.bisu = !ini.bisu;
    ini.trek.enabled = !ini.bisu;
    gambarSuara();
    return tarikSuara();
  }
  if (ini.minta) return;
  ini.minta = true;
  siapkanAudio();
  gambarSuara();
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
    var trek = stream.getAudioTracks()[0];
    if (suara !== ini) return trek.stop();
    ini.trek = trek;
    ini.bisu = false;
    trek.onended = function () { if (suara === ini) { ini.trek = null; ini.bisu = true; gambarSuara(); tarikSuara(); } }; // mikrofon dicabut atau izinnya ditarik
    Object.keys(ini.peer).forEach(function (sid) {
      // Setelah mikrofon diizinkan, browser mau memberi alamat lokal asli, jadi yang belum tersambung dicoba ulang.
      if (!tersambung(sid) && ini.sid < sid) tutupPeer(sid);
      else pasangMik(ini.peer[sid].pc);
    });
    tarikSuara();
  }).catch(function (e) {
    if (suara === ini) pesan(e.name === 'NotAllowedError' ? 'Izin mikrofon ditolak. Izinkan mikrofon untuk situs ini di browser.' : 'Mikrofon tidak bisa dipakai.');
  }).then(function () { ini.minta = false; if (suara === ini) gambarSuara(); });
}
function pasangMik(pc) { pc.getTransceivers().forEach(function (x) { x.sender.replaceTrack(suara.trek); }); }

// Browser bisa menahan suara sampai layar disentuh.
function putarSuara() {
  if (!suara) return;
  Object.keys(suara.peer).forEach(function (sid) { var a = suara.peer[sid].audio; if (a && a.paused) a.play().catch(function () {}); });
}
document.addEventListener('click', putarSuara);

function hentiSuara() {
  if (!suara) return;
  var ini = suara;
  Object.keys(ini.peer).forEach(tutupPeer);
  suara = null;
  clearTimeout(ini.timer);
  if (ini.trek) ini.trek.stop();
  panggil({ a: 'suara', kode: ini.kode, sid: ini.sid, henti: true }).catch(function () {});
  gambarSuara();
}

function tarikSuara() {
  var ini = suara;
  if (!ini) return;
  if (ini.sibuk) { ini.lagi = true; return; }
  clearTimeout(ini.timer);
  ini.sibuk = true;
  ini.lagi = false;
  var kirim = ini.antre.splice(0);
  panggil({ a: 'suara', sid: ini.sid, bisu: ini.bisu, kirim: kirim }).then(function (h) {
    if (suara !== ini) return;
    if (h.berhenti) return hentiSuara();
    if (h.salah) throw Error(h.salah);
    terimaSuara(h);
  }).catch(function () { ini.antre = kirim.concat(ini.antre); }).then(function () {
    if (suara !== ini) return;
    ini.sibuk = false;
    var lengkap = ini.anggota.length > 1 && ini.anggota.every(function (a) { return a.sid === ini.sid || tersambung(a.sid) || ini.gagal[a.sid] >= 3; });
    if (ini.lagi || ini.antre.length) tarikSuara(); // jawaban yang sudah siap langsung dikirim
    else ini.timer = setTimeout(tarikSuara, lengkap ? 6000 : 2000);
  });
}

function terimaSuara(h) {
  var dulu = JSON.stringify(suara.anggota);
  suara.anggota = h.anggota;
  suara.turn = h.turn || [];
  h.pesan.forEach(function (p) {
    var isi = JSON.parse(p.isi), peer = suara.peer[p.dari];
    if (isi.sdp.type === 'offer') jawab(p.dari, isi);
    else if (peer && peer.id === isi.id) peer.pc.setRemoteDescription(isi.sdp).catch(function () { gagalPeer(p.dari, peer); });
  });
  h.anggota.forEach(function (a) {
    var peer = suara.peer[a.sid];
    if (peer && !tersambung(a.sid) && Date.now() > peer.batas) gagalPeer(a.sid, peer);
    // Yang sid-nya lebih kecil selalu menawarkan, supaya dua HP tidak saling menawarkan bersamaan.
    if (!suara.peer[a.sid] && suara.sid < a.sid) tawarkan(a.sid);
  });
  Object.keys(suara.peer).forEach(function (sid) {
    if (!tersambung(sid) && !h.anggota.some(function (a) { return a.sid === sid; })) tutupPeer(sid);
  });
  if (dulu !== JSON.stringify(h.anggota)) gambarSuara();
}

function buatPeer(sid, id) {
  tutupPeer(sid);
  var pc = new RTCPeerConnection({ iceServers: ICE.concat(suara.turn) }), peer = suara.peer[sid] = { pc: pc, id: id, batas: Date.now() + 30000 };
  pc.ontrack = function (e) {
    peer.audio = document.createElement('audio');
    peer.audio.autoplay = true;
    peer.audio.setAttribute('playsinline', '');
    peer.audio.muted = !suara.dengar;
    peer.audio.volume = volSuara * volSuara;
    peer.audio.srcObject = new MediaStream([e.track]);
    document.body.appendChild(peer.audio);
    peer.audio.play().catch(function (e) { if (e.name === 'NotAllowedError') pesan('Ketuk layar sekali supaya suara teman terdengar.'); });
  };
  pc.onconnectionstatechange = function () {
    if (!suara || suara.peer[sid] !== peer) return;
    if (pc.connectionState === 'connected') suara.gagal[sid] = 0;
    if (pc.connectionState === 'failed') gagalPeer(sid, peer);
    gambarSuara();
  };
  return peer;
}

function tutupPeer(sid) {
  var peer = suara.peer[sid];
  if (!peer) return;
  delete suara.peer[sid];
  peer.pc.close();
  if (peer.audio) { peer.audio.srcObject = null; peer.audio.remove(); }
}

function gagalPeer(sid, peer) {
  if (!suara || suara.peer[sid] !== peer) return;
  tutupPeer(sid);
  suara.gagal[sid] = (suara.gagal[sid] || 0) + 1;
  var a = suara.anggota.filter(function (x) { return x.sid === sid; })[0];
  if (suara.gagal[sid] === 2 && a) pesan('Suara dengan ' + a.nama + ' tidak tersambung. Coba ganti jaringan, misalnya pakai Wi-Fi.');
  gambarSuara();
}

// Semua alamat jaringan dikumpulkan dulu lalu dikirim sekali, karena setiap pesan lewat server makan waktu sekitar satu detik.
function kirimSdp(sid, peer) {
  var pc = peer.pc;
  return new Promise(function (ya) {
    if (pc.iceGatheringState === 'complete') return ya();
    pc.addEventListener('icegatheringstatechange', function () { if (pc.iceGatheringState === 'complete') ya(); });
    setTimeout(ya, 2500);
  }).then(function () {
    if (!suara || suara.peer[sid] !== peer) return;
    suara.antre.push({ ke: sid, isi: JSON.stringify({ id: peer.id, sdp: pc.localDescription }) });
    tarikSuara();
  });
}
function tawarkan(sid) {
  var peer = buatPeer(sid, acakHex());
  peer.pc.addTransceiver('audio', { direction: 'sendrecv' });
  pasangMik(peer.pc);
  peer.pc.createOffer().then(function (o) { return peer.pc.setLocalDescription(o); }).then(function () { return kirimSdp(sid, peer); }).catch(function () { gagalPeer(sid, peer); });
}
function jawab(sid, isi) {
  var peer = buatPeer(sid, isi.id);
  peer.pc.setRemoteDescription(isi.sdp).then(function () {
    peer.pc.getTransceivers().forEach(function (x) { x.direction = 'sendrecv'; });
    pasangMik(peer.pc);
    return peer.pc.createAnswer();
  }).then(function (o) { return peer.pc.setLocalDescription(o); })
    .then(function () { return kirimSdp(sid, peer); }).catch(function () { gagalPeer(sid, peer); });
}

function ikonSuara(nama) {
  var a = suara && suara.anggota.filter(function (x) { return x.nama === nama; })[0];
  if (!a) return '';
  var saya = a.sid === suara.sid, bisu = saya ? suara.bisu : a.bisu, i = ['🎤', 'Mikrofon nyala'];
  if (!saya && !tersambung(a.sid)) i = suara.gagal[a.sid] >= 2 ? ['⚠️', 'Suara tidak tersambung'] : ['⏳', 'Suara sedang menyambung'];
  else if (bisu) i[1] = 'Mikrofon mati';
  return '<span class="mik' + (i[0] === '🎤' && bisu ? ' coret' : '') + '" data-sid="' + a.sid + '" title="' + i[1] + '">' + i[0] + '</span>';
}

function statusSuara() {
  if (!suara) return 'tidak didukung';
  var lain = suara.anggota.filter(function (a) { return a.sid !== suara.sid; }), ok = lain.filter(function (a) { return tersambung(a.sid); }).length;
  if (!lain.length) return 'menunggu';
  if (ok) return 'teman ' + ok + '/' + lain.length;
  return lain.some(function (a) { return suara.gagal[a.sid] >= 2; }) ? 'gagal' : 'menyambung';
}
function gambarSuara() {
  var dengar = !!suara && suara.dengar, bicara = !!suara && !suara.bisu, status = statusSuara();
  document.querySelectorAll('[data-speaker]').forEach(function (b) {
    b.innerHTML = '<span' + (dengar ? '' : ' class="coret"') + '>🔊</span><span class="kata"> Speaker</span><small>' + (suara && !dengar ? 'mati' : status) + '</small>';
    b.classList.toggle('nyala', dengar && status.indexOf('teman') === 0); // hijau hanya kalau benar-benar ada teman yang tersambung
    b.setAttribute('aria-pressed', dengar);
    b.setAttribute('aria-label', 'Speaker, ' + status);
  });
  document.querySelectorAll('[data-mik]').forEach(function (b) {
    b.innerHTML = '<span' + (bicara ? '' : ' class="coret"') + '>🎤</span><span class="kata"> Mik</span><small>' + (suara && suara.minta ? 'izin...' : bicara ? 'nyala' : 'mati') + '</small>';
    b.classList.toggle('nyala', bicara);
    b.setAttribute('aria-pressed', bicara);
    b.setAttribute('aria-label', 'Mikrofon');
  });
  if ($('setelan').open) gambarSetelan();
  if (S) gambar();
}

// Ikon menyala saat suara benar-benar terdengar, dan peringatan kalau mikrofon sendiri tidak menangkap apa pun.
setInterval(function () {
  if (!suara) return;
  var ini = suara, peer = Object.keys(ini.peer).filter(tersambung);
  peer.forEach(function (sid) {
    var sumber = ini.peer[sid].pc.getReceivers()[0].getSynchronizationSources()[0];
    tandaBicara(sid, !!sumber && sumber.audioLevel > 0.01);
  });
  if (!peer.length || ini.bisu) return;
  ini.peer[peer[0]].pc.getStats().then(function (s) {
    s.forEach(function (x) {
      if (x.type !== 'media-source' || x.totalAudioEnergy === undefined || suara !== ini) return;
      tandaBicara(ini.sid, x.audioLevel > 0.01);
      if (!x.totalAudioEnergy && x.totalSamplesDuration > 8 && !ini.hening) { ini.hening = true; pesan('Mikrofon Anda tidak menangkap suara. Periksa mikrofon atau izinnya.'); }
    });
  }).catch(function () {});
}, 300);
function tandaBicara(sid, ya) { document.querySelectorAll('[data-sid="' + sid + '"]').forEach(function (e) { e.classList.toggle('bicara', ya); }); }

// ---------- Setelan suara ----------
var ukurMik = null; // { trek, ctx, alat, data }
function aturVolSuara(n) { // 0 sampai 100
  volSuara = n / 100;
  simpanan.taruh('jr_volsuara', n);
  if (suara) Object.keys(suara.peer).forEach(function (sid) { var a = suara.peer[sid].audio; if (a) a.volume = volSuara * volSuara; });
}
function gambarSetelan() {
  var lain = suara ? suara.anggota.filter(function (a) { return a.sid !== suara.sid; }) : [], bicara = suara && suara.trek && !suara.bisu;
  isi('statusVoice', !suara ? '<li>Browser ini tidak mendukung voice. Buka link di Chrome atau Safari.</li>' : !lain.length ? '<li>Belum ada teman lain yang membuka room ini.</li>' : lain.map(function (a) {
    return '<li><b>' + esc(a.nama) + '</b>: ' + (tersambung(a.sid) ? '✅ tersambung, mik ' + (a.bisu ? 'mati' : 'nyala') : suara.gagal[a.sid] >= 2 ? '⚠️ gagal, jaringan Anda atau dia memblokir. Coba ganti Wi-Fi atau data seluler.' : '⏳ sedang menyambung') + '</li>';
  }).join(''));
  $('infoMik').textContent = bicara ? 'Dipakai: ' + (suara.trek.label || 'mikrofon bawaan') + '. Coba bicara, garis di bawah harus bergerak.' : 'Nyalakan Mik untuk mengetesnya.';
  $('levelMik').hidden = !bicara;
}
function bukaSetelan() {
  $('volEfek').value = efekNyala ? Math.round(volEfek * 100) : 0;
  $('volSuara').value = Math.round(volSuara * 100);
  var a = document.createElement('audio'); a.volume = .5; // iPhone menolak volume per halaman
  $('volSuara').disabled = a.volume === 1; $('infoVol').hidden = a.volume !== 1;
  gambarSetelan();
  $('setelan').showModal();
  var jam = setInterval(function () {
    if (!$('setelan').open) { clearInterval(jam); if (ukurMik) ukurMik.ctx.close(); ukurMik = null; return; }
    var trek = suara && suara.trek;
    if (!trek || !window.AudioContext) return;
    if (!ukurMik || ukurMik.trek !== trek) {
      if (ukurMik) ukurMik.ctx.close();
      var ctx = new AudioContext(), alat = ctx.createAnalyser();
      ctx.createMediaStreamSource(new MediaStream([trek])).connect(alat);
      ukurMik = { trek: trek, ctx: ctx, alat: alat, data: new Uint8Array(alat.fftSize) };
    }
    ukurMik.alat.getByteTimeDomainData(ukurMik.data);
    $('levelMik').value = Math.min(1, 3 * Math.max.apply(null, Array.from(ukurMik.data, function (x) { return Math.abs(x - 128) / 128; })));
  }, 100);
}
