// Lawan bot dan mode latihan, seluruhnya berjalan di HP ini memakai aturan yang sama (Game.js). Server hanya memeriksa sandi latihan.
var BOT = ['Bot Sari', 'Bot Joko', 'Bot Tono', 'Bot Rina'];
var latihan = null; // { isi: keadaan permainan (JSON), timer, tingkat: isi TINGKAT, petunjuk: boleh minta petunjuk }

function gudangLatihan() {
  return { sekarang: Date.now, baca: function () { return latihan.isi ? JSON.parse(latihan.isi) : null; }, tulis: function (s) { latihan.isi = JSON.stringify(s); } };
}
function prosesLatihan(q) { return proses(q, gudangLatihan()); }

function tanyaSandi() {
  $('aksi').dataset.info = '';
  bukaAksi('<h2>Mode latihan</h2><form><label>Sandi <input id="sandi" type="password" inputmode="numeric" autocomplete="off"></label>' +
    '<div class="kaki"><button type="button" class="tombol dua" data-x="batal">Batal</button><button class="tombol" id="bukaLatihan">Mulai latihan</button></div></form>');
  $('aksi').onclick = function (e) { if (e.target.dataset.x === 'batal') $('aksi').close(); };
  $('aksi').oncancel = null;
  $('aksi').querySelector('form').onsubmit = function (e) {
    e.preventDefault();
    $('bukaLatihan').disabled = true;
    panggil({ a: 'latihan', sandi: $('sandi').value }).then(function (h) {
      if (!$('aksi').open || S) return;
      $('aksi').close();
      if (h.cocok) mulaiLatihan(3, TINGKAT.latihan, true); else pesan('Sandi salah.');
    }).catch(function () { if ($('bukaLatihan')) $('bukaLatihan').disabled = false; pesan('Koneksi bermasalah. Coba lagi.'); });
  };
  $('sandi').focus();
}

function tanyaBot() {
  var pilihan = function (nama, isi, awal) { return '<div class="opsi">' + isi.map(function (x) { return '<label><input type="radio" name="' + nama + '" value="' + x[0] + '"' + (x[0] === awal ? ' checked' : '') + '>' + x[1] + '</label>'; }).join('') + '</div>'; };
  $('aksi').dataset.info = '';
  bukaAksi('<h2>Lawan bot</h2><form><fieldset><legend>Jumlah bot</legend>' + pilihan('jumlah', [['1', 1], ['2', 2], ['3', 3], ['4', 4]], '3') +
    '</fieldset><fieldset><legend>Tingkat kesulitan</legend>' + pilihan('tingkat', ['easy', 'medium', 'hard', 'impossible'].map(function (t) { return [t, TINGKAT[t].nama]; }), 'easy') +
    '</fieldset><p><small>Di Impossible, setiap bot mulai dengan ' + TINGKAT.impossible.kartu + ' kartu dagang terbaik dan gudang berisi rempah mahal. Nyaris mustahil dikalahkan.</small></p>' +
    '<div class="kaki"><button type="button" class="tombol dua" data-x="batal">Batal</button><button class="tombol">Mulai main</button></div></form>');
  $('aksi').onclick = function (e) { if (e.target.dataset.x === 'batal') $('aksi').close(); };
  $('aksi').oncancel = null;
  $('aksi').querySelector('form').onsubmit = function (e) {
    e.preventDefault();
    $('aksi').close();
    mulaiLatihan(+this.jumlah.value, TINGKAT[this.tingkat.value], false);
  };
}

function tokenBot(i) { return 'bot-latihan-nomor-' + i; }
function mulaiLatihan(nBot, tingkat, petunjuk) {
  var nama = $('nama').value.trim();
  latihan = { isi: '', tingkat: tingkat, petunjuk: petunjuk };
  document.body.classList.add('latihan');
  var s = prosesLatihan({ a: 'buat', token: token, nama: nama && !/^bot\b/i.test(nama) ? nama : 'Anda' }); // nama bot tidak boleh kembar
  BOT.slice(0, nBot).forEach(function (nama, i) { prosesLatihan({ a: 'gabung', kode: s.kode, token: tokenBot(i), nama: nama }); });
  mainLatihan();
  jadwal();
}
// Dipakai untuk ronde pertama dan setiap "Main lagi".
function mainLatihan() {
  var kode = JSON.parse(latihan.isi).kode;
  prosesLatihan({ a: 'ulang', kode: kode, token: token });
  muncul = {}; pindah = {}; datang = {};
  tampilNilai(null);
  prosesLatihan({ a: 'mulai', kode: kode, token: token, waktu: 0 });
  var s = JSON.parse(latihan.isi);
  beriModal(s, latihan.tingkat, function (p) { return p.token !== token; });
  latihan.isi = JSON.stringify(s);
  terima(prosesLatihan({ a: 'lihat', kode: kode, token: token, v: -1 }));
}
function hentiLatihan() {
  if (!latihan) return;
  clearTimeout(latihan.timer);
  tampilNilai(null);
  latihan = null;
  document.body.classList.remove('latihan');
}

// Dipanggil setiap keadaan berubah. Jedanya memberi waktu animasi langkah sebelumnya selesai.
function giliranBot() {
  clearTimeout(latihan.timer);
  $('istirahat').classList.remove('saran');
  if (S.fase !== 'main' || S.giliran === S.saya) return;
  latihan.timer = setTimeout(function () {
    var s = JSON.parse(latihan.isi), bot = s.pemain[s.giliran].token;
    var q = langkahBot(prosesLatihan({ a: 'lihat', kode: s.kode, token: bot, v: -1 }), latihan.tingkat);
    q.kode = s.kode; q.token = bot; q.v = s.v;
    prosesLatihan(q);
    terima(prosesLatihan({ a: 'lihat', kode: s.kode, token: token, v: -1 }));
  }, S.buang ? 300 : 1600);
}

// ---------- Petunjuk ----------
function sebutPesanan(id) { return '<b>' + esc(PAHLAWAN[id][0]) + '</b>'; }
function kubus(r) { return '<span class="isi">' + deret(r) + '</span>'; }
function kubusPilih(pilih) { return kubus([0, 1, 2, 3].map(function (c) { return pilih.filter(function (x) { return x === c; }).length; })); }
function sebutKartu(id) {
  var k = ISI[id];
  return k.naik ? 'naikkan rempah ' + k.naik + ' kali' : jumlah_(k.beri) ? 'tukar ' + kubus(k.beri) + ' menjadi ' + kubus(k.dapat) : 'panen ' + kubus(k.dapat);
}
function sebutLangkah(q) {
  if (q.a === 'buang') return 'Buang ' + kubusPilih(q.pilih);
  if (q.a === 'penuhi') return 'Penuhi pesanan ' + sebutPesanan(q.id) + ' (' + q.poin + ' poin)';
  if (q.a === 'istirahat') return 'Istirahat, ambil kembali ' + q.n + ' kartu';
  if (q.a === 'ambil') return 'Ambil kartu ke-' + (q.i + 1) + ' di Pasar: ' + sebutKartu(q.id) + (q.i ? ', bayar ' + kubusPilih(q.pilih) : ' (gratis)');
  var k = ISI[q.id], kali = function (r) { return r.map(function (x) { return x * q.n; }); };
  if (k.naik) return 'Naikkan ' + q.pilih.map(function (c) { return '<span class="isi">' + rempah(c) + '</span>→<span class="isi">' + rempah(c + 1) + '</span>'; }).join(', ');
  return jumlah_(k.beri) ? 'Tukar ' + kubus(kali(k.beri)) + ' menjadi ' + kubus(kali(k.dapat)) : 'Panen ' + kubus(k.dapat);
}
// v: keadaan saat langkah itu dipilih.
function alasanLangkah(x, v) {
  var q = x.q, tujuan = x.rencana.filter(function (l) { return l.a === 'penuhi'; })[0], ke = x.rencana.indexOf(tujuan), o = [];
  if (v.akhir) o.push('Ini putaran terakhir, jadi pilih yang langsung menambah poin paling banyak.');
  else if (q.a === 'penuhi') o.push('Rempahnya sudah lengkap. Ambil sekarang sebelum didahului lawan.');
  else if (q.a === 'ambil') o.push(x.rencana.slice(1).some(function (l) { return l.id === q.id && l.a === 'main'; }) ? 'Kartu ini langsung terpakai untuk rencana berikutnya.' : 'Kartu ini bisa dipakai berulang kali, jadi makin awal diambil makin berguna.');
  else if (q.a === 'istirahat') o.push('Kartu yang dibutuhkan untuk langkah berikutnya sudah terpakai, jadi ambil kembali dulu.');
  if (tujuan && ke > 0) {
    o.push('Sasarannya pesanan ' + sebutPesanan(tujuan.id) + ' (' + tujuan.poin + ' poin), ' + ke + ' giliran lagi.');
    var lawan = v.pemain.filter(function (p, i) { return i !== v.saya && bisaBayar_(p.r, MINTA[tujuan.id]); }).map(function (p) { return esc(p.nama); });
    if (lawan.length) o.push('Hati-hati, ' + lawan.join(' dan ') + ' sudah bisa mengambil pesanan itu lebih dulu.');
  }
  if (q.buang) o.push('Gudang akan kelebihan ' + q.buang + ' rempah; buang yang termurah.');
  return o.map(function (t) { return '<p>' + t + '</p>'; }).join('');
}
function beriPetunjuk() {
  var semua = pikir(S, KUAT_PETUNJUK[0], KUAT_PETUNJUK[1]), x = semua[0];
  if (!x) return;
  latihan.dibantu = S.v;
  var q = x.q, lain = semua.filter(function (y) { return y.q.a !== q.a || y.q.id !== q.id; })[0];
  var sampai = x.rencana.findIndex(function (l) { return l.a === 'penuhi'; }), rencana = x.rencana.slice(0, sampai < 0 ? 3 : sampai + 1);
  tanya('💡 ' + (q.a === 'main' ? 'Mainkan kartu ini' : q.a === 'ambil' ? 'Ambil kartu' : q.a === 'penuhi' ? 'Penuhi pesanan' : 'Istirahat'), function () {
    return '<div class="sebaris"><p><b>' + sebutLangkah(q) + '.</b></p>' + alasanLangkah(x, S) +
      (rencana.length > 1 ? '<p style="margin-bottom:2px">Rencananya:</p><ol>' + rencana.map(function (l, i) {
        // Rencana panjang diringkas: empat langkah pertama, lalu sasarannya.
        return rencana.length < 7 || i < 4 ? '<li>' + sebutLangkah(l) + '</li>' : i === rencana.length - 1 ? '<li value="' + (i + 1) + '">' + sebutLangkah(l) + '</li>' : '';
      }).join('') + '</ol>' : '') +
      (lain ? '<p>Pilihan lain' + (x.nilai - lain.nilai < 0.7 ? ' yang hampir sama bagusnya' : '') + ': ' + sebutLangkah(lain.q) + '.</p>' : '') + '</div>';
  }, '', null, 1, true);
  $('aksi').scrollTop = 0; // tombol Tutup yang mendapat fokus menggulung jendela ke bawah
  document.querySelectorAll('.saran').forEach(function (e) { e.classList.remove('saran'); });
  var e = q.a === 'istirahat' ? $('istirahat') : document.querySelector('#meja [data-' + q.a + '="' + q.i + '"]');
  if (!e) return;
  e.classList.add('saran');
  if (q.a === 'main') $('tangan').scrollLeft = e.offsetLeft - 40;
}

// ---------- Nilai langkah ----------
var MUTU = [[80, 'hijau', '🟢', 'Bagus'], [60, 'kuning', '🟡', 'Lumayan'], [40, 'oranye', '🟠', 'Kurang'], [0, 'merah', '🔴', 'Keliru']];
function mutuLangkah(persen) { return MUTU.filter(function (m) { return persen >= m[0]; })[0]; }
function tampilNilai(x) {
  latihan.nilai = x;
  $('nilai').hidden = !x;
  if (!x) return;
  var m = mutuLangkah(x.persen);
  $('nilai').className = 'tombol ' + m[1];
  $('nilai').innerHTML = '<b>' + x.persen + '%</b> ' + m[3];
  $('nilai').animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.12)' }, { transform: 'none' }], 350);
}
// v: keadaan sebelum melangkah. Langkah yang dipilih sesudah membuka petunjuk tidak dinilai.
function nilaiLangkahku(v, q) {
  if (!v.buang) tampilNilai(null);
  if (latihan.dibantu === v.v) return;
  var ini = latihan;
  setTimeout(function () { // sesudah animasi kartu, karena menghitungnya bisa menahan layar sebentar
    if (latihan !== ini || S.fase === 'main' && S.v < v.v) return;
    var x = nilaiLangkah(v, q);
    x.v = v;
    if (v.buang && latihan.nilai && latihan.nilai.persen <= x.persen) return; // membuang masih giliran yang sama: yang terburuk yang ditampilkan
    tampilNilai(x);
  }, 700);
}
function rinciNilai() {
  var x = latihan.nilai, m = mutuLangkah(x.persen), tepat = x.persen === 100;
  tanya(m[2] + ' ' + x.persen + '% ' + m[3], function () {
    return '<div class="sebaris"><p>Langkah Anda: <b>' + sebutLangkah(x.saya.q) + '.</b></p>' + (tepat ? '<p>Ini langkah terbaik yang saya temukan.</p>' : '<p>Lebih baik: <b>' + sebutLangkah(x.terbaik.q) + '.</b></p>') + alasanLangkah(tepat ? x.saya : x.terbaik, x.v) +
      '<p><small>' + MUTU.map(function (m, i) { return m[2] + ' ' + m[0] + '–' + (i ? MUTU[i - 1][0] - 1 : 100) + '% ' + m[3]; }).join(' &nbsp; ') + '</small></p></div>';
  }, '', null, 1, true);
  $('aksi').scrollTop = 0;
}
