// Aturan Juragan Rempah. Tanpa API Google, supaya bisa diuji dengan Node (test/cek.js).
// Rempah: 1 Kunyit, 2 Pala, 3 Kapulaga, 4 Cengkih. Di state disimpan sebagai jumlah [k,p,kap,c].
// Kartu dagang: ">12" = hasilkan, "11>3" = tukar (boleh berulang), "^2" = naikkan tingkat 2 kali.
var KARTU = ['>11', '^2', // dua kartu awal setiap pemain
  '>111', '>1111', '>12', '>3', '>112', '>4', '>13', '>22', '^3',
  '11>22', '11>3', '11>4', '111>4', '111>33', '111>222', '1111>34', '2>111', '2>13',
  '22>1113', '22>34', '22>114', '222>44', '222>334', '222>1133', '3>22', '3>112', '3>1122', '3>14',
  '33>44', '33>1124', '33>2224', '333>444', '4>33', '4>1113', '4>223', '4>1122', '44>2333', '44>1334',
  '12>4', '112>34', '13>222', '23>44', '14>333'];
var PESANAN = ['1122', '1133', '2222', '1144', '2233', '1333', '2224', '2244', '3333', '1344', '3344', '2444', '4444',
  '11222', '11133', '22233', '22333', '11444', '22244', '33344', '33444', '22444', '33333', '44444',
  '1123', '1234', '1124', '1334', '2234', '2344', '11234', '12234', '12334', '12344', '112233', '223344'];
var MUAT = 10, MAKS_PEMAIN = 5, MAKS_PENONTON = 5, TARGET_TIM = 10, WAKTU_MIN = 15, WAKTU_MAKS = 120;
// Giliran baru terlihat di HP lawan beberapa detik kemudian (polling), dan langkah di detik terakhir butuh waktu sampai ke server.
var JEDA_LIHAT = 4000, JEDA_KIRIM = 2000;
var JEDA_PUTUS = 60000; // mode tim: kalau pilihan lanjut/akhiri tidak dijawab selama ini, permainan dilanjutkan
var JEDA_LEWATI = 90000; // tanpa timer (waktu 0), pemain lain boleh melewati yang diam selama ini

function hitung_(teks) {
  var r = [0, 0, 0, 0];
  teks.split('').forEach(function (c) { r[c - 1]++; });
  return r;
}
function jumlah_(r) { return r[0] + r[1] + r[2] + r[3]; }
function poinPesanan_(id) {
  var r = hitung_(PESANAN[id]), jenis = r.filter(Boolean).length;
  return r[0] + 2 * r[1] + 3 * r[2] + 4 * r[3] + Math.max(0, jenis - 2);
}
function skor_(p) {
  return p.poin.reduce(function (t, id) { return t + poinPesanan_(id); }, 0) + 3 * p.emas + p.perak + p.r[1] + p.r[2] + p.r[3];
}
function kocok_(a) {
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1)), t = a[i];
    a[i] = a[j]; a[j] = t;
  }
  return a;
}
function tolak_(pesan) { var e = new Error(pesan); e.aturan = true; throw e; }
function bulat_(n, min, maks) {
  if (typeof n !== 'number' || n % 1 !== 0 || n < min || n > maks) tolak_('Pilihan tidak sah.');
  return n;
}
function bayar_(r, biaya) {
  for (var i = 0; i < 4; i++) if (r[i] < biaya[i]) tolak_('Rempah Anda tidak cukup.');
  for (i = 0; i < 4; i++) r[i] -= biaya[i];
}
function terima_(r, isi) { for (var i = 0; i < 4; i++) r[i] += isi[i]; }
function catat_(s, teks) { s.log.unshift(teks); s.log.length = Math.min(s.log.length, 8); }

function anggotaTim_(s, tim) { return s.pemain.filter(function (p) { return p.tim === tim; }); }
function skorTim_(s, tim) { return anggotaTim_(s, tim).reduce(function (t, p) { return t + skor_(p); }, 0); }
function namaTim_(s, tim) { return anggotaTim_(s, tim).map(function (p) { return p.nama; }).join(' dan '); }

function mulai_(s) {
  var n = s.pemain.length;
  if (n < 2) tolak_('Minimal 2 pemain.');
  if (s.tim && (anggotaTim_(s, 0).length !== 2 || anggotaTim_(s, 1).length !== 2)) tolak_('Mode tim butuh 2 orang di tiap tim.');
  s.tuan = s.pemain[0].token; // pembuat room, supaya tetap memimpin di ronde berikutnya
  kocok_(s.pemain);
  if (s.tim) { // kedua tim bergantian jalan
    var a = anggotaTim_(s, s.pemain[0].tim), b = anggotaTim_(s, 1 - s.pemain[0].tim);
    s.pemain = [a[0], b[0], a[1], b[1]];
  }
  s.pemain.forEach(function (p, i) { p.r = i === 0 ? [3, 0, 0, 0] : i < 3 ? [4, 0, 0, 0] : [3, 1, 0, 0]; });
  s.dek = kocok_(KARTU.map(function (_, i) { return i; }).slice(2));
  s.dekPesanan = kocok_(PESANAN.map(function (_, i) { return i; }));
  s.pasar = s.dek.splice(0, 6).map(function (id) { return { id: id, r: [0, 0, 0, 0] }; });
  s.pesanan = s.dekPesanan.splice(0, 5);
  s.emas = s.perak = 2 * n;
  s.target = s.tim ? TARGET_TIM : n <= 3 ? 6 : 5;
  s.giliran = 0;
  s.tenggat = 0;
  s.fase = 'main';
  catat_(s, 'Permainan dimulai. ' + s.pemain[0].nama + ' jalan pertama.');
}

// timJuara hanya diisi kalau permainan bubar karena satu tim habis keluar.
function selesai_(s, timJuara) {
  s.fase = 'selesai';
  if (s.tim) {
    var akhir = s.pemain[s.pemain.length - 1].tim; // seri: tim yang jalannya lebih akhir
    s.juara = timJuara !== undefined ? timJuara : skorTim_(s, akhir) >= skorTim_(s, 1 - akhir) ? akhir : 1 - akhir;
    if (s.ronde) anggotaTim_(s, s.juara).forEach(function (p) { p.menang = (p.menang || 0) + 1; });
    return;
  }
  if (!s.ronde) return;
  var juara = s.pemain.reduce(function (a, b) { return skor_(b) >= skor_(a) ? b : a; }); // seri: yang jalannya lebih akhir
  juara.menang = (juara.menang || 0) + 1;
}

// Kembali ke lobi dengan pemain yang sama; yang sudah keluar (token kosong) tidak ikut.
function ulang_(s, nama) {
  s.pemain = s.pemain.filter(function (p) { return p.token; }).map(function (p) {
    return { nama: p.nama, token: p.token, r: [0, 0, 0, 0], tangan: [0, 1], pakai: [], poin: [], emas: 0, perak: 0, menang: p.menang || 0, tim: p.tim };
  }).sort(function (a, b) { return (b.token === s.tuan) - (a.token === s.tuan); });
  s.fase = 'lobi';
  s.giliran = s.buang = s.tenggat = 0;
  s.akhir = s.emasHabis = s.bubar = s.jeda = false;
  s.aksi = null;
  s.pasar = []; s.pesanan = []; s.log = [];
  catat_(s, nama + ' mengajak main lagi.');
}

function lanjut_(s) {
  s.buang = 0;
  s.tenggat = 0; // diisi proses() dengan waktu giliran berikutnya
  do {
    s.giliran = (s.giliran + 1) % s.pemain.length;
    if (s.giliran === 0 && s.akhir) { selesai_(s); return catat_(s, 'Permainan selesai.'); }
  } while (!s.pemain[s.giliran].token); // kursi yang ditinggalkan di mode tim
}

function istirahat_(p) { p.tangan = p.tangan.concat(p.pakai); p.pakai = []; }

function langkah_(s, q) {
  var p = s.pemain[s.giliran], i, n, aksi = { no: s.v + 1, p: s.giliran, a: q.a }; // langkah terakhir, untuk animasi di semua HP
  if (s.buang && q.a !== 'buang') tolak_('Buang kelebihan rempah dulu.');
  if (q.a === 'buang') {
    if (!s.buang) tolak_('Tidak ada yang perlu dibuang.');
    if (!Array.isArray(q.pilih) || q.pilih.length !== s.buang) tolak_('Pilih ' + s.buang + ' rempah.');
    q.pilih.forEach(function (c) { bayar_(p.r, hitung_(String(bulat_(c, 0, 3) + 1))); });
    return lanjut_(s);
  }
  if (q.a === 'main') {
    i = bulat_(q.i, 0, p.tangan.length - 1);
    var kartu = KARTU[p.tangan[i]];
    if (kartu[0] === '^') {
      if (!Array.isArray(q.pilih) || !q.pilih.length || q.pilih.length > +kartu[1]) tolak_('Pilih rempah yang dinaikkan.');
      q.pilih.forEach(function (c) {
        bayar_(p.r, hitung_(String(bulat_(c, 0, 2) + 1)));
        p.r[c + 1]++;
      });
    } else {
      var sisi = kartu.split('>');
      n = sisi[0] ? bulat_(q.n, 1, 50) : 1;
      bayar_(p.r, hitung_(sisi[0]).map(function (x) { return x * n; }));
      terima_(p.r, hitung_(sisi[1]).map(function (x) { return x * n; }));
    }
    aksi.id = p.tangan[i];
    p.pakai.push(p.tangan.splice(i, 1)[0]);
    catat_(s, p.nama + (kartu[0] === '>' ? ' memanen rempah.' : kartu[0] === '^' ? ' menaikkan mutu rempah.' : ' menukar rempah' + (n > 1 ? ' ' + n + ' kali.' : '.')));
  } else if (q.a === 'ambil') {
    i = bulat_(q.i, 0, s.pasar.length - 1);
    if (!Array.isArray(q.pilih) || q.pilih.length !== i) tolak_('Pilih ' + i + ' rempah untuk membayar.');
    q.pilih.forEach(function (c, k) {
      bayar_(p.r, hitung_(String(bulat_(c, 0, 3) + 1)));
      s.pasar[k].r[c]++;
    });
    var x = s.pasar.splice(i, 1)[0];
    aksi.i = i; aksi.id = x.id; aksi.pilih = q.pilih;
    terima_(p.r, x.r);
    p.tangan.push(x.id);
    if (s.dek.length) s.pasar.push({ id: s.dek.shift(), r: [0, 0, 0, 0] });
    catat_(s, p.nama + ' mengambil kartu dagang.');
  } else if (q.a === 'istirahat') {
    istirahat_(p);
    catat_(s, p.nama + ' beristirahat.');
  } else if (q.a === 'penuhi') {
    i = bulat_(q.i, 0, s.pesanan.length - 1);
    bayar_(p.r, hitung_(PESANAN[s.pesanan[i]]));
    var id = s.pesanan.splice(i, 1)[0];
    aksi.i = i; aksi.id = id;
    p.poin.push(id);
    if (s.dekPesanan.length) s.pesanan.push(s.dekPesanan.shift());
    // Emas di pesanan pertama, perak di kedua; saat emas habis, perak pindah ke pertama.
    if (i === 0 && s.emas) { s.emas--; p.emas++; }
    else if (s.perak && i === (s.emasHabis ? 0 : 1)) { s.perak--; p.perak++; }
    if (!s.emas) s.emasHabis = true;
    catat_(s, p.nama + ' memenuhi pesanan ' + poinPesanan_(id) + ' poin.');
    var terkumpul = s.tim ? anggotaTim_(s, p.tim).reduce(function (t, x) { return t + x.poin.length; }, 0) : p.poin.length;
    if (terkumpul >= s.target && !s.akhir) { s.akhir = true; catat_(s, 'Putaran terakhir!'); }
  } else tolak_('Perintah tidak dikenal.');

  s.aksi = aksi;
  s.buang = Math.max(0, jumlah_(p.r) - MUAT);
  if (!s.buang) lanjut_(s);
}

function buangMurah_(r) { for (var c = 0; jumlah_(r) > MUAT;) { if (r[c]) r[c]--; else c++; } }

function lewati_(s, sekarang) {
  if (sekarang < s.tenggat + JEDA_KIRIM) tolak_('Waktunya belum habis.');
  if (s.jeda) return putuskan_(s, true);
  var p = s.pemain[s.giliran];
  catat_(s, s.waktu ? 'Waktu ' + p.nama + ' habis.' : 'Giliran ' + p.nama + ' dilewati.');
  if (s.buang) buangMurah_(p.r);
  else istirahat_(p);
  s.turn++;
  lanjut_(s);
}

// Yang memilih lanjut atau akhiri: pembuat room, atau pemain pertama yang masih ada kalau ia yang keluar.
function pemutus_(s) {
  var t = s.pemain.map(function (p) { return p.token; }), i = t.indexOf(s.tuan);
  return i >= 0 ? i : t.findIndex(Boolean);
}
function putuskan_(s, lanjut) {
  s.jeda = false;
  s.tenggat = 0;
  if (!lanjut) selesai_(s);
  catat_(s, lanjut ? 'Permainan dilanjutkan.' : 'Permainan diakhiri.');
}

function keluar_(s, i) {
  if (s.tim && s.fase === 'main') { // kursi dan kartunya tetap dihitung untuk timnya
    var pergi = s.pemain[i];
    pergi.token = '';
    if (!anggotaTim_(s, pergi.tim).some(function (p) { return p.token; })) {
      s.bubar = true;
      s.buang = 0;
      s.jeda = false;
      selesai_(s, 1 - pergi.tim);
      return catat_(s, pergi.nama + ' keluar, jadi ' + namaTim_(s, s.juara) + ' menang.');
    }
    catat_(s, pergi.nama + ' keluar dari permainan.');
    if (i === s.giliran) { buangMurah_(pergi.r); lanjut_(s); }
    s.tenggat = 0;
    s.jeda = s.fase === 'main';
    return;
  }
  var p = s.pemain.splice(i, 1)[0];
  catat_(s, p.nama + ' keluar dari room.');
  if (s.fase !== 'main') return;
  s.aksi = null; // nomor kursinya bergeser
  if (s.pemain.length < 2) { s.buang = 0; s.giliran = 0; return selesai_(s); }
  if (i < s.giliran) s.giliran--;
  else if (i === s.giliran) {
    s.buang = s.tenggat = 0; // kursinya langsung ditempati pemain berikutnya
    if (i === s.pemain.length) { s.giliran--; lanjut_(s); } // ia kursi terakhir, jadi putaran habis
  }
}

// Penonton tidak menaikkan s.v, supaya yang datang dan pergi tidak membatalkan langkah pemain.
function penonton_(s) { return s.penonton || []; }
function namaPenonton_(s) { return penonton_(s).map(function (p) { return p.nama; }); }

// Yang boleh dilihat satu pemain: tanpa token, urutan dek, atau isi tangan dan poin lawan. Penonton tidak melihat tangan siapa pun.
function tampilan_(s, token, sekarang) {
  var selesai = s.fase === 'selesai', aku = s.pemain.filter(function (p) { return p.token === token; })[0], tamu = penonton_(s).filter(function (p) { return p.token === token; })[0];
  return {
    kode: s.kode, v: s.v, fase: s.fase, giliran: s.giliran, buang: s.buang, target: s.target, akhir: !!s.akhir, log: s.log,
    pasar: s.pasar, pesanan: s.pesanan, emas: s.emas, perak: s.perak, emasHabis: !!s.emasHabis, waktu: s.waktu, sisa: s.tenggat - sekarang, ronde: !!s.ronde, riwayat: s.riwayat || [], aksi: s.aksi || null, tim: !!s.tim, juara: s.tim && selesai ? s.juara : null, bubar: !!s.bubar, jeda: s.jeda ? pemutus_(s) : null,
    saya: s.pemain.map(function (p) { return p.token; }).indexOf(token), nonton: tamu ? tamu.nama : null, penonton: namaPenonton_(s),
    pemain: s.pemain.map(function (p) {
      var milik = p.token === token;
      return {
        nama: p.nama, r: p.r, emas: p.emas, perak: p.perak, nTangan: p.tangan.length, nPakai: p.pakai.length, nPoin: p.poin.length, menang: p.menang || 0, tim: p.tim, pergi: !p.token,
        tangan: milik ? p.tangan : null, pakai: milik ? p.pakai : null, skor: milik || selesai || s.tim && aku && aku.tim === p.tim ? skor_(p) : null
      };
    })
  };
}

function simpan_(s, sekarang, gudang) {
  if (s.fase === 'main' && !s.tenggat) s.tenggat = sekarang + (s.jeda ? JEDA_PUTUS : s.waktu ? s.waktu * 1000 + JEDA_LIHAT : JEDA_LEWATI);
  // Catatan tiap permainan di room ini: d lama dalam detik, t jumlah giliran semua pemain.
  if (s.fase === 'main' && !s.mulai) { s.mulai = sekarang; s.turn = 0; }
  if (s.fase === 'selesai' && s.mulai) { s.riwayat = (s.riwayat || []).concat({ d: Math.round((sekarang - s.mulai) / 1000), t: s.turn }); s.mulai = 0; }
  s.v++;
  s.ubah = sekarang;
  gudang.tulis(s);
}

// Suara mengalir langsung antar-HP; server hanya menitipkan pesan penyambung. Disimpan terpisah dari keadaan permainan.
var UMUR_SUARA = 40000;
function suara_(s, q, sekarang, gudang) {
  var sid = String(q.sid || '');
  if (!/^[a-f0-9]{16}$/.test(sid)) tolak_('Sesi suara tidak sah.');
  var kotak = gudang.bacaSuara(s.kode) || { anggota: {}, pesan: [] }, token = String(q.token), hadir = s.pemain.concat(penonton_(s));
  Object.keys(kotak.anggota).forEach(function (x) {
    var a = kotak.anggota[x], masih = hadir.some(function (p) { return p.token === a.token; });
    if (!masih || a.token === token || sekarang - a.t > UMUR_SUARA) delete kotak.anggota[x];
  });
  if (!q.henti) {
    kotak.anggota[sid] = { token: token, t: sekarang, bisu: !!q.bisu };
    (Array.isArray(q.kirim) ? q.kirim : []).slice(0, 12).forEach(function (p) {
      if (p && typeof p.isi === 'string' && p.isi.length < 12000) kotak.pesan.push({ dari: sid, ke: String(p.ke), isi: p.isi });
    });
  }
  kotak.pesan = kotak.pesan.filter(function (p) { return kotak.anggota[p.ke] && kotak.anggota[p.dari]; });
  var untukku = kotak.pesan.filter(function (p) { return p.ke === sid; });
  kotak.pesan = kotak.pesan.filter(function (p) { return p.ke !== sid; }).slice(-30);
  gudang.tulisSuara(s.kode, kotak);
  if (q.henti) return { berhenti: true };
  return {
    pesan: untukku.map(function (p) { return { dari: p.dari, isi: p.isi }; }),
    anggota: Object.keys(kotak.anggota).map(function (x) {
      var a = kotak.anggota[x];
      return { sid: x, bisu: a.bisu, nama: hadir.filter(function (p) { return p.token === a.token; })[0].nama };
    })
  };
}

// Obrolan tertulis. Disimpan terpisah dari keadaan permainan, supaya pesan tidak membatalkan langkah yang sedang dikirim.
function chatUntuk_(s, saya, sejak, gudang) {
  return (gudang.bacaChat(s.kode) || []).filter(function (m) { return m.n > sejak && (m.tim === undefined || saya >= 0 && m.tim === s.pemain[saya].tim); })
    .map(function (m) { return { n: m.n, nama: m.nama, teks: m.teks, tim: m.tim !== undefined, nonton: m.nonton }; });
}
function chat_(s, saya, tamu, q, sekarang, gudang) {
  var teks = String(q.teks || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!teks) tolak_('Tulis pesannya dulu.');
  var semua = gudang.bacaChat(s.kode) || [], akhir = semua.length ? semua[semua.length - 1].n : 0;
  var m = { n: Math.max(akhir + 1, sekarang), nama: tamu ? tamu.nama : s.pemain[saya].nama, teks: teks };
  if (tamu) m.nonton = true;
  if (q.tim === true && !tamu && s.tim && s.fase !== 'lobi') m.tim = s.pemain[saya].tim;
  gudang.tulisChat(s.kode, semua.concat(m).slice(-50));
  return { chat: chatUntuk_(s, saya, +q.c || 0, gudang) };
}

// gudang: { baca(kode) -> state|null, tulis(state), bacaSuara(kode), tulisSuara(kode, kotak), bacaChat(kode), tulisChat(kode, pesan), sekarang() }. Pemanggil wajib mengunci selain untuk 'lihat'.
function proses(q, gudang) {
  try {
    q = q || {};
    var token = String(q.token || ''), sekarang = gudang.sekarang(), s;
    if (!/^[\w-]{16,64}$/.test(token)) tolak_('Sesi tidak sah. Muat ulang halaman.');
    var nama = String(q.nama || '').trim().replace(/\s+/g, ' ').slice(0, 16);

    if (q.a === 'buat') {
      if (!nama) tolak_('Isi nama dulu.');
      var kode;
      do {
        kode = '';
        for (var k = 0; k < 4; k++) kode += 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)];
      } while (gudang.baca(kode));
      s = { kode: kode, v: 0, fase: 'lobi', pemain: [], giliran: 0, buang: 0, log: [], pasar: [], pesanan: [], emas: 0, perak: 0, waktu: 60, tenggat: 0, ronde: true };
      if (gudang.tulisChat) gudang.tulisChat(kode, []); // kode lama bisa terpakai lagi; permainan lawan bot tidak punya obrolan
    } else {
      s = gudang.baca(String(q.kode || '').toUpperCase());
      if (!s && q.a === 'keluar') return { keluar: true };
      if (!s && q.a === 'suara') return { berhenti: true };
      if (!s) tolak_('Room tidak ditemukan atau sudah kedaluwarsa.');
    }
    var saya = s.pemain.map(function (p) { return p.token; }).indexOf(token), tamu = penonton_(s).filter(function (p) { return p.token === token; })[0];

    if (q.a === 'suara') return saya < 0 && !tamu ? { berhenti: true } : suara_(s, q, sekarang, gudang);
    if (q.a === 'chat') return saya < 0 && !tamu ? tolak_('Anda tidak ada di room ini.') : chat_(s, saya, tamu, q, sekarang, gudang);
    if (q.a === 'lihat') {
      var h = q.v === s.v ? { sama: true, sisa: s.tenggat - sekarang } : tampilan_(s, token, sekarang);
      h.penonton = namaPenonton_(s);
      if ((saya >= 0 || tamu) && q.c !== undefined) h.chat = chatUntuk_(s, saya, +q.c || 0, gudang);
      return h;
    }
    if (q.a === 'keluar') {
      if (saya >= 0) {
        // Setelah selesai, namanya dibiarkan supaya yang lain tetap melihat hasilnya.
        if (s.fase === 'selesai') s.pemain[saya].token = '';
        else keluar_(s, saya);
        simpan_(s, sekarang, gudang);
      } else if (tamu) {
        s.penonton.splice(s.penonton.indexOf(tamu), 1);
        gudang.tulis(s);
      }
      return { keluar: true };
    }
    if (q.a === 'buat' || q.a === 'gabung') {
      var menonton = q.a === 'gabung' && (q.nonton === true || s.fase !== 'lobi'); // permainan sudah berjalan: hanya bisa menonton
      if (saya >= 0 || tamu && menonton) return tampilan_(s, token, sekarang);
      if (!nama) tolak_('Isi nama dulu.');
      if (menonton && penonton_(s).length >= MAKS_PENONTON) tolak_('Penonton di room ini sudah penuh.');
      if (!menonton && s.pemain.length >= (s.tim ? 4 : MAKS_PEMAIN)) tolak_('Room sudah penuh.' + (tamu ? '' : ' Anda masih bisa menonton.'));
      // Kursi kosong tidak dihitung: yang keluar boleh kembali menonton dengan nama yang sama.
      if (s.pemain.concat(penonton_(s)).some(function (p) { return p.token && p !== tamu && p.nama.toLowerCase() === nama.toLowerCase(); })) tolak_('Nama itu sudah dipakai di room ini.');
      if (menonton) {
        s.penonton = penonton_(s).concat({ nama: nama, token: token });
        gudang.tulis(s);
        return tampilan_(s, token, sekarang);
      }
      if (tamu) s.penonton.splice(s.penonton.indexOf(tamu), 1); // penonton ikut main
      s.pemain.push({ nama: nama, token: token, r: [0, 0, 0, 0], tangan: [0, 1], pakai: [], poin: [], emas: 0, perak: 0, tim: anggotaTim_(s, 0).length <= anggotaTim_(s, 1).length ? 0 : 1 });
    } else {
      if (saya < 0) tolak_('Anda bukan pemain di room ini.');
      // Beberapa HP bisa melaporkan waktu habis bersamaan; yang terlambat cukup menerima keadaan terbaru.
      if (q.a === 'lewati' && q.v !== s.v || q.a === 'ulang' && s.fase !== 'selesai') return tampilan_(s, token, sekarang);
      // Di lobi versi tidak dicek: mengubah timer lalu langsung menekan Mulai harus berhasil.
      if (q.a !== 'atur' && q.a !== 'mulai' && q.a !== 'ulang' && q.v !== s.v) tolak_('Keadaan sudah berubah, coba lagi.'); // juga menahan klik ganda
      if (q.a === 'mulai' || q.a === 'atur') {
        if (s.fase !== 'lobi') tolak_('Permainan sudah dimulai.');
        // Di lobi, pemain pertama adalah pembuat room. Kalau ia keluar, pemain berikutnya menggantikan.
        // Pemain lain hanya boleh memindahkan dirinya sendiri ke tim lain.
        if (saya !== 0) q = { a: q.a, pindah: q.a === 'atur' && q.pindah === s.pemain[saya].nama ? q.pindah : tolak_('Hanya pembuat room yang bisa melakukan ini.') };
        if (q.waktu !== undefined) s.waktu = q.waktu === 0 ? 0 : bulat_(q.waktu, WAKTU_MIN, WAKTU_MAKS);
        if (q.ronde !== undefined) s.ronde = q.ronde === true;
        if (q.tim !== undefined) s.tim = q.tim === true;
        s.pemain.forEach(function (p) { if (p.nama === q.pindah) p.tim = 1 - p.tim; });
        if (q.a === 'mulai') mulai_(s);
      } else if (q.a === 'ulang') ulang_(s, s.pemain[saya].nama);
      else {
        if (s.fase !== 'main') tolak_('Permainan tidak sedang berjalan.');
        if (q.a === 'lewati') lewati_(s, sekarang);
        else if (q.a === 'putuskan') {
          if (!s.jeda || saya !== pemutus_(s)) tolak_('Bukan Anda yang memilih.');
          putuskan_(s, q.lanjut === true);
        } else if (s.jeda) tolak_('Menunggu pilihan lanjut atau akhiri.');
        else {
          if (saya !== s.giliran) tolak_('Bukan giliran Anda.');
          langkah_(s, q);
          if (!s.buang) s.turn++; // giliran baru habis setelah kelebihan rempah dibuang
        }
      }
    }
    simpan_(s, sekarang, gudang);
    return tampilan_(s, token, sekarang);
  } catch (e) {
    if (!e.aturan) throw e;
    return { salah: e.message };
  }
}

if (typeof module !== 'undefined') module.exports = { proses: proses, KARTU: KARTU, PESANAN: PESANAN, hitung_: hitung_, jumlah_: jumlah_, poinPesanan_: poinPesanan_, kocok_: kocok_ };
