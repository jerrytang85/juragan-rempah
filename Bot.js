// Otak bot dan petunjuk mode latihan. Hanya memakai yang boleh dilihat pemain itu (hasil tampilan_ di Game.js), jadi bot tidak mengintip.
// Cara berpikir: mencoba rangkaian langkahnya sendiri beberapa giliran ke depan dan menyimpan yang paling menjanjikan (beam search).
// shortcut: langkah lawan tidak diramalkan, cukup diwakili SABAR; ramalkan kalau bot terasa terlalu mudah.
if (typeof require !== 'undefined') { var aturan = require('./Game.js'), KARTU = aturan.KARTU, PESANAN = aturan.PESANAN, hitung_ = aturan.hitung_, jumlah_ = aturan.jumlah_, poinPesanan_ = aturan.poinPesanan_, kocok_ = aturan.kocok_; }
var SABAR = 0.9; // poin yang baru didapat satu giliran kemudian dihargai 90%
var KUAT_PETUNJUK = [60, 9]; // [banyak rangkaian yang disimpan, giliran ke depan]
// asal: peluang bot melangkah sembarangan. kartu dan r: modal awal tambahan, terlihat oleh pemain.
var TINGKAT = {
  easy: { nama: 'Easy', kuat: [4, 2], asal: 0.6 },
  medium: { nama: 'Medium', kuat: [12, 4], asal: 0.2 },
  hard: { nama: 'Hard', kuat: KUAT_PETUNJUK },
  impossible: { nama: 'Impossible', kuat: KUAT_PETUNJUK, kartu: 5, r: [0, 2, 3, 4] },
  latihan: { nama: 'Latihan', kuat: [12, 4] }
};
var ISI = KARTU.map(function (k) { return k[0] === '^' ? { naik: +k[1] } : { beri: hitung_(k.split('>')[0]), dapat: hitung_(k.split('>')[1]) }; });
var MINTA = PESANAN.map(hitung_);

function bisaBayar_(r, b) { return r[0] >= b[0] && r[1] >= b[1] && r[2] >= b[2] && r[3] >= b[3]; }
function termurah_(r, n) {
  var o = []; r = r.slice();
  while (o.length < n) { var c = r.findIndex(Boolean); r[c]--; o.push(c); }
  return o;
}
function tanpa_(r, pilih) { r = r.slice(); pilih.forEach(function (c) { r[c]--; }); return r; }

// Seberapa dekat isi gudang dengan pesanan yang masih ada.
function peluang_(r, pesanan) {
  var baik = 0;
  pesanan.forEach(function (o) {
    var kurang = 0, b = MINTA[o.id];
    for (var c = 0; c < 4; c++) kurang += Math.max(0, b[c] - r[c]) * (c + 1);
    baik = Math.max(baik, o.poin * Math.pow(0.86, kurang));
  });
  return baik + 0.15 * (r[1] + 2 * r[2] + 3 * r[3]);
}

function langkahKartu_(r, id) {
  var k = ISI[id], hasil = [];
  if (k.naik) {
    var ada = {};
    (function coba(x, pilih) {
      if (pilih.length) { var kunci = x.join(); if (ada[kunci]) return; ada[kunci] = 1; hasil.push({ r: x, pilih: pilih }); }
      if (pilih.length < k.naik) for (var c = 0; c < 3; c++) if (x[c]) { var y = x.slice(); y[c]--; y[c + 1]++; coba(y, pilih.concat(c)); }
    })(r, []);
    return hasil;
  }
  // Semua ulangan dibayar di awal, jadi hasil tukaran tidak bisa dipakai membayar ulangan berikutnya.
  for (var n = 1, x = r; bisaBayar_(r, k.beri.map(function (m) { return m * n; })) && n < 9; n++) {
    x = x.map(function (m, c) { return m - k.beri[c] + k.dapat[c]; });
    hasil.push({ r: x, n: n });
    if (!jumlah_(k.beri)) break;
  }
  return hasil;
}

// Semua langkah dari satu keadaan. Keadaan: { r, tangan, pakai, pesanan: [{id, poin}], pasar: [{id, r}] }
function cabang_(s, ke) {
  var o = [];
  function tambah(q, ubah) {
    var t = { r: s.r, tangan: s.tangan, pakai: s.pakai, pesanan: s.pesanan, pasar: s.pasar, dapat: 0 };
    for (var k in ubah) t[k] = ubah[k];
    var lebih = jumlah_(t.r) - 10;
    if (lebih > 0) { t.r = tanpa_(t.r, termurah_(t.r, lebih)); q.buang = lebih; }
    o.push({ q: q, s: t });
  }
  s.pesanan.forEach(function (p, i) {
    if (bisaBayar_(s.r, MINTA[p.id])) tambah({ a: 'penuhi', i: i, id: p.id, poin: p.poin }, { r: s.r.map(function (x, c) { return x - MINTA[p.id][c]; }), pesanan: s.pesanan.filter(function (x) { return x !== p; }), dapat: p.poin });
  });
  s.tangan.forEach(function (id, i) {
    var sisa = s.tangan.filter(function (x) { return x !== id; }), pakai = s.pakai.concat(id);
    langkahKartu_(s.r, id).forEach(function (h) { tambah({ a: 'main', i: i, id: id, n: h.n, pilih: h.pilih }, { r: h.r, tangan: sisa, pakai: pakai }); });
  });
  if (s.pakai.length) tambah({ a: 'istirahat', n: s.pakai.length }, { tangan: s.tangan.concat(s.pakai), pakai: [] });
  // Pasar cepat berubah, jadi hanya dihitung untuk giliran ini dan berikutnya.
  if (ke < 2) s.pasar.forEach(function (x, i) {
    if (jumlah_(s.r) < i) return;
    var pilih = termurah_(s.r, i);
    tambah({ a: 'ambil', i: i, id: x.id, pilih: pilih }, { r: tanpa_(s.r, pilih).map(function (m, c) { return m + x.r[c]; }), tangan: s.tangan.concat(x.id), pasar: s.pasar.filter(function (y) { return y !== x; }) });
  });
  return o;
}

// Mengembalikan pilihan terbaik untuk tiap langkah pertama, terurut: [{ q, nilai, rencana: [q, ...] }]
// pertama: pengganti daftar langkah pertama, untuk menilai langkah tertentu.
function pikir(v, lebar, dalam, pertama) {
  var p = v.pemain[v.saya], target = v.target, bonus = function (i) { return i === 0 && v.emas ? 3 : v.perak && i === (v.emasHabis ? 0 : 1) ? 1 : 0; };
  var sisa = Math.min.apply(null, v.pemain.map(function (x) { return target - x.nPoin; })), punya = p.tangan.length + p.pakai.length;
  if (v.akhir) dalam = 1; else dalam = Math.min(dalam, 2 + sisa * 4);
  // Kartu tambahan berharga di awal permainan, karena dipakai berulang kali.
  var hargaKartu = v.akhir ? 0 : Math.max(0, 7 - punya) * 0.55 * Math.min(1, sisa / target + 0.1);
  var awal = { r: p.r, tangan: p.tangan, pakai: p.pakai, pesanan: v.pesanan.map(function (id, i) { return { id: id, poin: poinPesanan_(id) + bonus(i) }; }), pasar: v.pasar };
  var barisan = [{ s: awal, poin: 0, akar: null, rencana: [] }], akar = [];
  for (var t = 0; t < dalam; t++) {
    var berikut = {}, pot = Math.pow(SABAR, t);
    barisan.forEach(function (b) {
      (t || !pertama ? cabang_(b.s, t) : pertama(b.s)).forEach(function (c) {
        var ambil = c.q.a === 'ambil' ? hargaKartu * mutu_(c.q.id) : 0;
        var poin = b.poin + pot * (c.s.dapat + ambil), a = b.akar || { q: c.q, nilai: -1e9, rencana: [] };
        if (!b.akar) akar.push(a);
        var akhir = v.akhir ? c.s.r[1] + c.s.r[2] + c.s.r[3] : pot * SABAR * peluang_(c.s.r, c.s.pesanan) * 0.75 + 0.06 * c.s.tangan.length;
        var n = { s: c.s, poin: poin, nilai: poin + akhir, akar: a, rencana: b.rencana.concat(c.q) };
        // Langkah pertama yang sama tetap dibedakan, supaya setiap pilihan punya kesempatan dinilai.
        var kunci = n.s.r.join() + '|' + n.s.tangan.slice().sort().join() + '|' + n.s.pesanan.length + '|' + n.s.pasar.length;
        if (!berikut[kunci] || berikut[kunci].nilai < n.nilai) berikut[kunci] = n;
      });
    });
    barisan = Object.keys(berikut).map(function (k) { return berikut[k]; }).sort(function (x, y) { return y.nilai - x.nilai; }).slice(0, lebar);
    if (!barisan.length) break;
    if (t === dalam - 1 || t === 0) barisan.forEach(function (n) { var x = n.nilai - (t === dalam - 1 ? 0 : 100); if (x > n.akar.nilai) { n.akar.nilai = x; n.akar.rencana = n.rencana; } });
  }
  return akar.sort(function (x, y) { return y.nilai - x.nilai; });
}
// Menilai langkah pemain seperti analisis catur: 100 = setara langkah terbaik yang ditemukan.
// v: yang dilihat pemain sebelum melangkah, q: perintah yang dikirimnya. Hasil: { persen, saya, terbaik }
var LUNAK = 3; // selisih 3 poin terhadap langkah terbaik menjadi 37%
function nilaiLangkah(v, q) {
  function buang(s) {
    var o = [];
    (function coba(r, pilih, dari) {
      if (pilih.length === v.buang) return o.push({ q: { a: 'buang', pilih: pilih }, s: { r: r, tangan: s.tangan, pakai: s.pakai, pesanan: s.pesanan, pasar: s.pasar, dapat: 0 } });
      for (var c = dari; c < 4; c++) if (r[c]) coba(tanpa_(r, [c]), pilih.concat(c), c);
    })(s.r, [], 0);
    return o;
  }
  function langkahIni(s) {
    if (v.buang) return buang(s).filter(function (c) { return c.q.pilih.join() === q.pilih.slice().sort().join(); });
    var c = cabang_(s, 0).filter(function (c) { return c.q.a === q.a && (q.i === undefined || c.q.i === q.i); })[0];
    if (q.a !== 'main' && q.a !== 'ambil') return [c];
    // Pembayaran dan banyaknya tukaran mengikuti pilihan pemain, yang belum tentu ada di daftar cabang_.
    var r = s.r, k = ISI[c.q.id];
    if (q.a === 'ambil') r = tanpa_(r, q.pilih).map(function (m, x) { return m + s.pasar[q.i].r[x]; });
    else if (k.naik) q.pilih.forEach(function (x) { r = tanpa_(r, [x]); r[x + 1]++; });
    else r = r.map(function (m, x) { return m + q.n * (k.dapat[x] - k.beri[x]); });
    var lebih = jumlah_(r) - 10;
    c.q.n = q.n; c.q.pilih = q.pilih; c.q.buang = Math.max(0, lebih);
    c.s.r = lebih > 0 ? tanpa_(r, termurah_(r, lebih)) : r;
    return [c];
  }
  var terbaik = pikir(v, KUAT_PETUNJUK[0], KUAT_PETUNJUK[1], v.buang ? buang : null)[0], saya = pikir(v, KUAT_PETUNJUK[0], KUAT_PETUNJUK[1], langkahIni)[0];
  return { persen: Math.round(100 * Math.exp(Math.min(0, saya.nilai - terbaik.nilai) / LUNAK)), saya: saya, terbaik: terbaik };
}
function mutu_(id) {
  var k = ISI[id]; if (k.naik) return 1.1;
  var nilai = k.dapat.reduce(function (t, x, c) { return t + x * (c + 1); }, 0) - k.beri.reduce(function (t, x, c) { return t + x * (c + 1); }, 0);
  return nilai / 2.6;
}

function buangTerbaik(v) {
  var p = v.pemain[v.saya], pesanan = v.pesanan.map(function (id) { return { id: id, poin: poinPesanan_(id) }; }), baik = null;
  (function coba(r, pilih, dari) {
    if (pilih.length === v.buang) { var n = v.akhir ? r[1] + r[2] + r[3] : peluang_(r, pesanan); if (!baik || n > baik.n) baik = { n: n, pilih: pilih }; return; }
    for (var c = dari; c < 4; c++) if (r[c]) coba(tanpa_(r, [c]), pilih.concat(c), c);
  })(p.r, [], 0);
  return { a: 'buang', pilih: baik.pilih };
}

// Perintah siap kirim untuk proses() di Game.js.
function langkahBot(v, tingkat) {
  if (v.buang) return buangTerbaik(v);
  var semua = pikir(v, tingkat.kuat[0], tingkat.kuat[1]), q = semua[Math.random() < tingkat.asal ? Math.floor(Math.random() * semua.length) : 0];
  return q ? q.q : { a: 'istirahat' };
}

// Modal awal bot: kartu dagang terbaik dari dek dan isi gudang. s: keadaan lengkap sesudah mulai_().
function beriModal(s, tingkat, iniBot) {
  if (!tingkat.kartu) return;
  s.dek.sort(function (a, b) { return mutu_(b) - mutu_(a); });
  s.pemain.filter(iniBot).forEach(function (p) { p.r = tingkat.r.slice(); p.tangan = p.tangan.concat(s.dek.splice(0, tingkat.kartu)); });
  kocok_(s.dek);
}
if (typeof module !== 'undefined') module.exports = { langkahBot: langkahBot, nilaiLangkah: nilaiLangkah, pikir: pikir, beriModal: beriModal, TINGKAT: TINGKAT, KUAT_PETUNJUK: KUAT_PETUNJUK };
