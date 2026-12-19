// Obrolan suara: setiap pasang pemain tersambung langsung (WebRTC), pesan penyambung lewat server room.
// shortcut: tanpa server TURN, jadi sebagian jaringan seluler tidak bisa tersambung; tambahkan TURN di ICE kalau sering gagal.
var ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
var suara = null; // { sid, kode, stream, bisu, anggota, peer: {sid: {pc, audio, id, batas}}, gagal: {sid: n}, antre: [] }

function acakHex() { return Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function tersambung(sid) { return !!suara.peer[sid] && suara.peer[sid].pc.connectionState === 'connected'; }

function tombolSuara() {
  if (suara) {
    if (!suara.stream) return;
    suara.bisu = !suara.bisu;
    suara.stream.getAudioTracks()[0].enabled = !suara.bisu;
    gambarSuara();
    return tarikSuara();
  }
  if (!navigator.mediaDevices || !window.RTCPeerConnection) return pesan('Browser ini tidak mendukung suara. Buka link di Chrome atau Safari.');
  var ini = suara = { sid: acakHex(), kode: S.kode, bisu: false, anggota: [], peer: {}, gagal: {}, antre: [] };
  gambarSuara();
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
    if (suara !== ini) return stream.getTracks().forEach(function (t) { t.stop(); });
    ini.stream = stream;
    gambarSuara();
    tarikSuara();
  }).catch(function (e) {
    if (suara !== ini) return;
    suara = null;
    gambarSuara();
    pesan(e.name === 'NotAllowedError' ? 'Izin mikrofon ditolak. Izinkan mikrofon untuk situs ini di browser.' : 'Mikrofon tidak bisa dipakai.');
  });
}

function hentiSuara() {
  if (!suara) return;
  var ini = suara;
  Object.keys(ini.peer).forEach(tutupPeer);
  suara = null;
  clearTimeout(ini.timer);
  if (ini.stream) ini.stream.getTracks().forEach(function (t) { t.stop(); });
  panggil({ a: 'suara', kode: ini.kode, sid: ini.sid, henti: true }).catch(function () {});
  gambarSuara();
}

function tarikSuara() {
  var ini = suara;
  if (!ini || !ini.stream) return;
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
    var lengkap = ini.anggota.every(function (a) { return a.sid === ini.sid || tersambung(a.sid) || ini.gagal[a.sid] >= 3; });
    if (ini.lagi || ini.antre.length) tarikSuara(); // jawaban yang sudah siap langsung dikirim
    else ini.timer = setTimeout(tarikSuara, lengkap ? 6000 : 2000);
  });
}

function terimaSuara(h) {
  var dulu = JSON.stringify(suara.anggota);
  suara.anggota = h.anggota;
  h.pesan.forEach(function (p) {
    var isi = JSON.parse(p.isi), peer = suara.peer[p.dari];
    if (isi.sdp.type === 'offer') jawab(p.dari, isi);
    else if (peer && peer.id === isi.id) peer.pc.setRemoteDescription(isi.sdp).catch(function () { gagalPeer(p.dari, peer); });
  });
  h.anggota.forEach(function (a) {
    var peer = suara.peer[a.sid];
    if (peer && !tersambung(a.sid) && Date.now() > peer.batas) gagalPeer(a.sid, peer);
    // Yang sid-nya lebih kecil selalu menawarkan, supaya dua HP tidak saling menawarkan bersamaan.
    if (!suara.peer[a.sid] && suara.sid < a.sid && !(suara.gagal[a.sid] >= 3)) tawarkan(a.sid);
  });
  Object.keys(suara.peer).forEach(function (sid) {
    if (!tersambung(sid) && !h.anggota.some(function (a) { return a.sid === sid; })) tutupPeer(sid);
  });
  if (dulu !== JSON.stringify(h.anggota)) gambarSuara();
}

function buatPeer(sid, id) {
  tutupPeer(sid);
  var pc = new RTCPeerConnection({ iceServers: ICE }), peer = suara.peer[sid] = { pc: pc, id: id, batas: Date.now() + 30000 };
  suara.stream.getTracks().forEach(function (t) { pc.addTrack(t, suara.stream); });
  pc.ontrack = function (e) {
    peer.audio = document.createElement('audio');
    peer.audio.autoplay = true;
    peer.audio.setAttribute('playsinline', '');
    peer.audio.srcObject = e.streams[0] || new MediaStream([e.track]);
    document.body.appendChild(peer.audio);
    peer.audio.play().catch(function () { pesan('Ketuk layar sekali supaya suara teman terdengar.'); document.addEventListener('click', function () { peer.audio.play().catch(function () {}); }, { once: true }); });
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
  if (suara.gagal[sid] === 3 && a) pesan('Suara dengan ' + a.nama + ' tidak tersambung. Coba ganti jaringan, misalnya pakai Wi-Fi.');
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
  peer.pc.createOffer().then(function (o) { return peer.pc.setLocalDescription(o); }).then(function () { return kirimSdp(sid, peer); }).catch(function () { gagalPeer(sid, peer); });
}
function jawab(sid, isi) {
  var peer = buatPeer(sid, isi.id);
  peer.pc.setRemoteDescription(isi.sdp).then(function () { return peer.pc.createAnswer(); }).then(function (o) { return peer.pc.setLocalDescription(o); })
    .then(function () { return kirimSdp(sid, peer); }).catch(function () { gagalPeer(sid, peer); });
}

function ikonSuara(nama) {
  var a = suara && suara.anggota.filter(function (x) { return x.nama === nama; })[0];
  if (!a) return '';
  var saya = a.sid === suara.sid, bisu = saya ? suara.bisu : a.bisu;
  return !saya && !tersambung(a.sid) ? '<span title="Suara sedang menyambung">⏳</span>' : bisu ? '<span title="Mikrofon mati">🔇</span>' : '<span title="Mikrofon nyala">🎤</span>';
}
function gambarSuara() {
  document.querySelectorAll('[data-suara]').forEach(function (b) {
    b.textContent = !suara ? 'Nyalakan suara' : !suara.stream ? 'Menunggu izin...' : suara.bisu ? '🔇 Mik mati' : '🎤 Mik nyala';
    b.classList.toggle('nyala', !!suara && !!suara.stream && !suara.bisu);
  });
  if (S) gambar();
}
