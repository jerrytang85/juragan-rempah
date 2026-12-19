// Mode latihan: melawan 3 bot, seluruhnya berjalan di HP ini memakai aturan yang sama (Game.js). Server hanya memeriksa sandi.
var BOT = ['Bot Sari', 'Bot Joko', 'Bot Tono'];
var latihan = null; // { isi: keadaan permainan (JSON), timer }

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
      if (h.cocok) mulaiLatihan(); else pesan('Sandi salah.');
    }).catch(function () { if ($('bukaLatihan')) $('bukaLatihan').disabled = false; pesan('Koneksi bermasalah. Coba lagi.'); });
  };
  $('sandi').focus();
}

function tokenBot(i) { return 'bot-latihan-nomor-' + i; }
function mulaiLatihan() {
  latihan = { isi: '' };
  document.body.classList.add('latihan');
  var s = prosesLatihan({ a: 'buat', token: token, nama: $('nama').value.trim() || 'Anda' });
  BOT.forEach(function (nama, i) { prosesLatihan({ a: 'gabung', kode: s.kode, token: tokenBot(i), nama: nama }); });
  mainLatihan();
  jadwal();
}
// Dipakai untuk ronde pertama dan setiap "Main lagi".
function mainLatihan() {
  var kode = JSON.parse(latihan.isi).kode;
  prosesLatihan({ a: 'ulang', kode: kode, token: token });
  muncul = {}; pindah = {}; datang = {};
  terima(prosesLatihan({ a: 'mulai', kode: kode, token: token, waktu: 0 }));
}
function hentiLatihan() {
  if (!latihan) return;
  clearTimeout(latihan.timer);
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
    var q = langkahBot(prosesLatihan({ a: 'lihat', kode: s.kode, token: bot, v: -1 }), KUAT_BOT);
    q.kode = s.kode; q.token = bot; q.v = s.v;
    prosesLatihan(q);
    terima(prosesLatihan({ a: 'lihat', kode: s.kode, token: token, v: -1 }));
  }, S.buang ? 300 : 1600);
}

// ---------- Petunjuk ----------
function sebutPesanan(id) { return '<b>' + esc(PAHLAWAN[id][0]) + '</b>'; }
function kubus(r) { return '<span class="isi">' + deret(r) + '</span>'; }
function kubusPilih(pilih) { return kubus([0, 1, 2, 3].map(function (c) { return pilih.filter(function (x) { return x === c; }).length; })); }
function sebutLangkah(q) {
  if (q.a === 'penuhi') return 'Penuhi pesanan ' + sebutPesanan(q.id) + ' (' + q.poin + ' poin)';
  if (q.a === 'istirahat') return 'Istirahat, ambil kembali ' + q.n + ' kartu';
  if (q.a === 'ambil') return 'Ambil kartu ke-' + (q.i + 1) + ' di Pasar' + (q.i ? ', bayar ' + kubusPilih(q.pilih) : ' (gratis)');
  var k = ISI[q.id], kali = function (r) { return r.map(function (x) { return x * q.n; }); };
  if (k.naik) return 'Naikkan ' + q.pilih.map(function (c) { return '<span class="isi">' + rempah(c) + '</span>→<span class="isi">' + rempah(c + 1) + '</span>'; }).join(', ');
  return jumlah_(k.beri) ? 'Tukar ' + kubus(kali(k.beri)) + ' menjadi ' + kubus(kali(k.dapat)) : 'Panen ' + kubus(k.dapat);
}
function alasanLangkah(x) {
  var q = x.q, tujuan = x.rencana.filter(function (l) { return l.a === 'penuhi'; })[0], ke = x.rencana.indexOf(tujuan), o = [];
  if (S.akhir) o.push('Ini putaran terakhir, jadi pilih yang langsung menambah poin paling banyak.');
  else if (q.a === 'penuhi') o.push('Rempahnya sudah lengkap. Ambil sekarang sebelum didahului lawan.');
  else if (q.a === 'ambil') o.push(x.rencana.slice(1).some(function (l) { return l.id === q.id && l.a === 'main'; }) ? 'Kartu ini langsung terpakai dalam rencana di bawah.' : 'Kartu ini bisa dipakai berulang kali, jadi makin awal diambil makin berguna.');
  else if (q.a === 'istirahat') o.push('Kartu yang dibutuhkan untuk langkah berikutnya sudah terpakai, jadi ambil kembali dulu.');
  if (tujuan && ke > 0) {
    o.push('Sasarannya pesanan ' + sebutPesanan(tujuan.id) + ' (' + tujuan.poin + ' poin), ' + ke + ' giliran lagi.');
    var lawan = S.pemain.filter(function (p, i) { return i !== S.saya && bisaBayar_(p.r, MINTA[tujuan.id]); }).map(function (p) { return esc(p.nama); });
    if (lawan.length) o.push('Hati-hati, ' + lawan.join(' dan ') + ' sudah bisa mengambil pesanan itu lebih dulu.');
  }
  if (q.buang) o.push('Gudang akan kelebihan ' + q.buang + ' rempah; buang yang termurah.');
  return o.map(function (t) { return '<p>' + t + '</p>'; }).join('');
}
function beriPetunjuk() {
  var semua = pikir(S, KUAT_PETUNJUK[0], KUAT_PETUNJUK[1]), x = semua[0];
  if (!x) return;
  var q = x.q, lain = semua.filter(function (y) { return y.q.a !== q.a || y.q.id !== q.id; })[0];
  var sampai = x.rencana.findIndex(function (l) { return l.a === 'penuhi'; }), rencana = x.rencana.slice(0, sampai < 0 ? 3 : sampai + 1);
  tanya('💡 ' + (q.a === 'main' ? 'Mainkan kartu ini' : q.a === 'ambil' ? 'Ambil kartu' : q.a === 'penuhi' ? 'Penuhi pesanan' : 'Istirahat'), function () {
    return '<div class="sebaris"><p><b>' + sebutLangkah(q) + '.</b></p>' + alasanLangkah(x) +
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
