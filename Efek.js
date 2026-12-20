// Efek suara, layar tetap nyala, dan animasi langkah. Dipakai index.html (S, $, simpanan, deret, total).

// ---------- Efek suara: nada dibuat langsung oleh browser, tanpa file ----------
var efekNyala = true, volEfek = 1, audio = null; // pilihan tersimpan dibaca di akhir index.html
// [frekuensi, mulai (detik), lama (detik)]
var NADA = {
  giliran: [[880, 0, .2], [1175, .2, .4]],
  kartu: [[700, 0, .12], [1000, .08, .18]],
  rempah: [[900, 0, .12], [1300, .1, .2]],
  pesanan: [[784, 0, .15], [988, .12, .15], [1175, .24, .15], [1568, .36, .5]],
  detik: [[1200, 0, .12]],
  menang: [[784, 0, .18], [784, .18, .14], [988, .32, .18], [1175, .5, .18], [1568, .68, .7]],
  selesai: [[784, 0, .3], [659, .25, .3], [523, .5, .6]]
};
function bunyi(nama, tunda) {
  if (!efekNyala || !volEfek || !audio || audio.state !== 'running' || document.hidden) return;
  NADA[nama].forEach(function (n) {
    var t = audio.currentTime + (tunda || 0) / 1000 + n[1], o = audio.createOscillator(), g = audio.createGain();
    o.type = 'triangle'; o.frequency.value = n[0];
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.45 * volEfek * volEfek, t + .008); // speaker HP kecil: nada pendek, rendah, atau pelan tidak terdengar
    g.gain.exponentialRampToValueAtTime(.001, t + n[2] + .06);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + n[2] + .08);
  });
}
// Browser baru mengizinkan suara setelah layar disentuh; iPhone bisa menghentikannya lagi setelah ada telepon.
function siapkanAudio() {
  // Tanpa ini iPhone membisukan efek saat sakelar senyap aktif. Mikrofon butuh jenis sesi lain.
  if (S && navigator.audioSession) navigator.audioSession.type = suara && (suara.trek || suara.minta) ? 'play-and-record' : 'playback';
  if (!efekNyala || !window.AudioContext) return;
  if (!audio) audio = new AudioContext();
  if (audio.state !== 'running') return audio.resume().catch(function () {});
}
document.addEventListener('click', siapkanAudio, true);
function contohEfek() { Promise.resolve(siapkanAudio()).then(function () { bunyi('pesanan'); }); } // sekaligus untuk mengecek volume
function aturVolEfek(n) { // 0 sampai 100
  volEfek = n / 100;
  efekNyala = n > 0;
  simpanan.taruh('jr_volefek', n);
  simpanan.taruh('jr_efek', efekNyala ? '1' : '0');
  gambarEfek();
}
function gambarEfek() {
  document.querySelectorAll('[data-efek]').forEach(function (b) {
    b.innerHTML = '<span' + (efekNyala ? '' : ' class="coret"') + '>🔔</span><span class="kata"> Efek suara: ' + (efekNyala ? 'nyala' : 'mati') + '</span>';
    b.setAttribute('aria-pressed', efekNyala);
    b.setAttribute('aria-label', 'Efek suara');
    b.onclick = function () {
      efekNyala = !efekNyala;
      if (efekNyala && !volEfek) return $('volEfek').value = 100, aturVolEfek(100), contohEfek();
      simpanan.taruh('jr_efek', efekNyala ? '1' : '0');
      gambarEfek();
      contohEfek();
    };
  });
}

// ---------- Layar tetap nyala selama di room, kecuali 10 menit tidak ada perubahan ----------
var layar = null, mintaLayar = false, perubahan = 0;
function jagaLayar() {
  var perlu = !!S && !document.hidden && Date.now() - perubahan < 600000;
  if (!perlu && layar) layar.release().catch(function () {});
  if (!perlu || layar || mintaLayar || !navigator.wakeLock) return;
  mintaLayar = true;
  navigator.wakeLock.request('screen').then(function (k) {
    layar = k;
    k.addEventListener('release', function () { layar = null; });
  }).catch(function () {}).then(function () { mintaLayar = false; }); // ditolak misalnya saat hemat baterai; dicoba lagi nanti
}
setInterval(jagaLayar, 15000);
document.addEventListener('visibilitychange', jagaLayar);
document.addEventListener('click', jagaLayar);

// ---------- Animasi ----------
// Meja digambar ulang beberapa kali per langkah. Karena itu waktu mulai tiap animasi dicatat di sini dan gambar()
// melanjutkannya dengan animation-delay negatif, sedangkan kartu yang terbang ada di lapisan sendiri (#terbang).
var muncul = {}, pindah = {}, datang = {}, LAMA = 450;
function gerak(kunci) {
  var now = Date.now(), p = pindah[kunci], umur = now - (muncul[kunci] = muncul[kunci] || now);
  if (p && now - p.t < LAMA) return { kelas: ' pindah', gaya: '--d:' + p.d + ';animation-delay:' + (p.t - now) + 'ms' };
  return umur < LAMA ? { kelas: ' baru', gaya: 'animation-delay:' + -umur + 'ms' } : { kelas: '', gaya: '' };
}
// Rempah yang baru didapat muncul tepat saat kubus yang terbang sampai.
function deretDatang(r, i) {
  var d = datang[i], sisa = d ? d.t - Date.now() : -1e4;
  if (sisa < -300) return deret(r);
  return r.map(function (n, c) {
    var m = Math.min(n, d.r[c]);
    return rempah(c).repeat(n - m) + rempah(c).replace('class="', 'style="animation-delay:' + sisa + 'ms" class="datang ').repeat(m);
  }).join('');
}

// Letak elemen di dalam meja. Di HP tegak meja diputar 90 derajat, jadi sumbunya dibalik lagi.
function kotak(el) {
  var m = $('meja').getBoundingClientRect(), r = el.getBoundingClientRect();
  return getComputedStyle($('meja')).transform === 'none' ? { x: r.left - m.left, y: r.top - m.top, w: r.width, h: r.height }
    : { x: r.top - m.top, y: m.right - r.right, w: r.height, h: r.width };
}
function kotakPemain(i) {
  var k = kotak($('pemain').children[i]), l = kotak($('pemain'));
  k.y = Math.max(l.y, Math.min(k.y, l.y + l.h - k.h)); // barisnya bisa sedang tergulung
  return k;
}
function pakaiAnimasi() { return !document.hidden && !matchMedia('(prefers-reduced-motion:reduce)').matches && !!$('meja').animate; }

// Menerbangkan el dari kotak a. Setiap titik: [waktu ms, kotak tujuan, skala, opasitas]. Hanya transform dan opacity, supaya ringan.
function terbang(el, a, titik) {
  el.style.cssText += ';position:absolute;margin:0;left:' + a.x + 'px;top:' + a.y + 'px;width:' + a.w + 'px;height:' + a.h + 'px';
  $('terbang').appendChild(el);
  var awal = titik[0][0], lama = titik[titik.length - 1][0] - awal;
  el.animate(titik.map(function (t) {
    return { offset: (t[0] - awal) / lama, opacity: t[3], easing: 'cubic-bezier(.4,0,.2,1)',
      transform: 'translate3d(' + (t[1].x + t[1].w / 2 - a.x - a.w / 2) + 'px,' + (t[1].y + t[1].h / 2 - a.y - a.h / 2) + 'px,0) scale(' + t[2] + ')' };
  }), { delay: awal, duration: lama, fill: 'both' }).onfinish = function () { el.remove(); };
}
function terbangKubus(r, dari, ke, mulai) {
  var n = 0;
  r.forEach(function (x, c) {
    for (; x > 0; x--, n++) {
      var k = document.createElement('span'), u = parseFloat(getComputedStyle($('gudang')).gridTemplateColumns) || 16, t = mulai + n * 35;
      k.className = 'r r' + c;
      var a = { x: dari.x + dari.w / 2 - u / 2, y: dari.y + dari.h / 2 - u / 2, w: u, h: u };
      terbang(k, a, [[t, a, .4, 0], [t + 60, a, 1, 1], [t + 340, ke, 1, 1], [t + 400, ke, .5, 0]]);
    }
  });
}
function salin(el) {
  var k = el.cloneNode(true);
  k.className = k.className.replace(/ (baru|pindah|bisa|tak|pakai)\b/g, '');
  k.removeAttribute('style');
  return k;
}

// Dipanggil sebelum meja digambar ulang dengan keadaan h. Mengembalikan fungsi yang dijalankan sesudahnya, atau null.
function siapkanLangkah(h) {
  var a = h.aksi, p = a && h.pemain[a.p], awal = S && a && S.pemain[a.p];
  if (!S || S.kode !== h.kode || S.fase !== 'main' || !a || S.aksi && S.aksi.no === a.no || a.no <= S.v || !awal || awal.nama !== p.nama || a.a === 'istirahat') return null;
  bunyi(a.a === 'penuhi' ? 'pesanan' : a.a === 'ambil' ? 'kartu' : 'rempah', a.a === 'penuhi' ? 400 : 0);
  if (!pakaiAnimasi()) return null;
  var now = Date.now(), beda = p.r.map(function (x, c) { return x - awal.r[c]; });
  var dapat = beda.map(function (x) { return Math.max(0, x); }), beri = beda.map(function (x) { return Math.max(0, -x); });
  var kartu, dari, kunci = S.kode, saya = a.p === S.saya;

  if (a.a === 'main') {
    var slot = saya ? $('tangan').children[S.pemain[a.p].tangan.indexOf(a.id)] : null, jeda = total(beri) ? 600 : 300;
    if (slot) { dari = kotak(slot); kartu = salin(slot); }
    else { kartu = document.createElement('div'); kartu.className = 'kartu ' + jenis(a.id); kartu.innerHTML = isiKartu(a.id); }
    if (total(dapat)) datang[a.p] = { t: now + jeda + 330, r: dapat };
    return function () {
      var o = kotakPemain(a.p), panggung = kotak($('pasar').children[0]), pusat = saya ? kotak($('gudang')) : o, d = dari || panggung;
      terbang(kartu, d, [[0, dari || o, dari ? 1 : .3, dari ? 1 : 0], [300, panggung, panggung.w / d.w * 1.05, 1], [1150, panggung, panggung.w / d.w * 1.05, 1], [1400, panggung, panggung.w / d.w * .9, 0]]);
      terbangKubus(beri, pusat, panggung, 220);
      terbangKubus(dapat, panggung, pusat, jeda);
    };
  }

  // Kartu di meja: kubus dibayar dulu, lalu kartunya terbang ke pemain dan sisa baris bergeser mengisi tempatnya.
  var ambil = a.a === 'ambil', lama = ambil ? S.pasar.map(function (x) { return x.id; }) : S.pesanan, kini = ambil ? h.pasar.map(function (x) { return x.id; }) : h.pesanan;
  var baris = $(ambil ? 'pasar' : 'pesanan').children;
  if (lama[a.i] !== a.id) return null;
  var bayar = ambil ? a.pilih.length : 1, berangkat = bayar ? 420 : 60, huruf = ambil ? 'd' : 'p';
  dari = kotak(baris[a.i + 1]); kartu = salin(baris[a.i + 1]);
  kini.forEach(function (id, i) {
    var j = lama.indexOf(id);
    if (j < 0) muncul[kunci + huruf + id] = now + berangkat + 250;
    else if (j !== i) pindah[kunci + huruf + id] = { t: now + berangkat + 80, d: j - i };
  });
  if (ambil && saya) muncul[kunci + 't' + a.id] = now + berangkat + 380;
  if (ambil && total(dapat)) datang[a.p] = { t: now + berangkat + 480, r: dapat };
  var kolom = ambil ? a.pilih.map(function (c, i) { return [c, kotak(baris[i + 1])]; }) : null;
  return function () {
    var o = kotakPemain(a.p), pusat = saya ? kotak($('gudang')) : o, tujuan = o;
    if (ambil && saya) { var t = $('tangan').querySelectorAll('button'); $('tangan').scrollLeft = Math.max(0, t[t.length - 1].offsetLeft + t[t.length - 1].offsetWidth - $('tangan').clientWidth + 8); tujuan = kotak(t[t.length - 1]); }
    var pas = ambil && saya ? tujuan.w / dari.w : .35;
    terbang(kartu, dari, [[0, dari, 1, 1], [berangkat, dari, 1, 1], [berangkat + 120, dari, 1.06, 1], [berangkat + 520, tujuan, pas, 1], [berangkat + 620, tujuan, pas, 0]]);
    if (ambil) kolom.forEach(function (x, i) { var r = [0, 0, 0, 0]; r[x[0]] = 1; terbangKubus(r, pusat, x[1], i * 35); });
    else terbangKubus(hitung(AWAL.pesanan[a.id]), pusat, dari, 0);
  };
}
