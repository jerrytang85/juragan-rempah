// Obrolan tertulis di room. Pesan baru menumpang di polling 'lihat'; server hanya menyimpan 50 pesan terakhir di cache.
var chat = { kode: '', isi: [], baru: 0, tim: false }; // isi: [{n, nama, teks, tim}], baru: belum dibaca, tim: kirim ke tim saja
var waktuGelembung;

function chatAkhir(kode) { return chat.kode === kode && chat.isi.length ? chat.isi[chat.isi.length - 1].n : 0; }

// Dipanggil untuk setiap jawaban server yang membawa pesan (lihat panggil() di index.html).
function terimaChat(baru, kode) {
  var pertama = chat.kode !== kode; // baru masuk atau memuat ulang: riwayat tidak dibunyikan
  if (pertama) chat = { kode: kode, isi: [], baru: 0, tim: false };
  var akhir = chatAkhir(kode);
  baru = baru.filter(function (m) { return m.n > akhir; });
  if (!baru.length) return;
  chat.isi = chat.isi.concat(baru).slice(-50);
  var lain = baru.filter(function (m) { return !S || m.nama !== S.pemain[S.saya].nama; }), m = lain[lain.length - 1];
  if (!pertama && m && !$('chat').open) {
    chat.baru += lain.length;
    $('gelembung').innerHTML = '<b>' + esc(m.nama) + (m.tim ? ' (tim)' : '') + ':</b> ' + esc(m.teks);
    $('gelembung').hidden = false;
    clearTimeout(waktuGelembung);
    waktuGelembung = setTimeout(function () { $('gelembung').hidden = true; }, 5000);
    bunyi('rempah');
  }
  gambarChat();
}

function gambarChat() {
  var bisaTim = S && S.tim && S.fase !== 'lobi', saya = S && S.pemain[S.saya].nama;
  if (!bisaTim) chat.tim = false;
  document.querySelectorAll('[data-chat]').forEach(function (b) { b.innerHTML = '💬 Chat' + (chat.baru ? ' <span class="angka">' + chat.baru + '</span>' : ''); });
  $('tujuanChat').hidden = !bisaTim;
  $('tujuanChat').textContent = chat.tim ? 'Ke: Tim saja' : 'Ke: Semua';
  $('tujuanChat').classList.toggle('nyala', chat.tim);
  // Terbaru di atas, tepat di bawah kotak tulis, supaya tetap terlihat saat papan ketik HP terbuka.
  isi('isiChat', chat.isi.slice().reverse().map(function (m) { return '<li' + (m.nama === saya ? ' class="saya"' : '') + '><b>' + esc(m.nama) + (m.tim ? ' (tim)' : '') + '</b> ' + esc(m.teks) + '</li>'; }).join('') || '<li>Belum ada pesan.</li>');
}

function bukaChat() {
  chat.baru = 0;
  $('gelembung').hidden = true;
  $('infoChat').textContent = '';
  gambarChat();
  $('chat').showModal();
  $('teksChat').focus();
}

function kirimChat(e) {
  e.preventDefault();
  $('teksChat').focus(); // papan ketik HP tetap terbuka setelah tombol Kirim diketuk
  var teks = $('teksChat').value.trim();
  if (!teks || $('kirimChat').disabled) return;
  $('kirimChat').disabled = true;
  $('infoChat').textContent = 'Mengirim...';
  panggil({ a: 'chat', teks: teks, tim: chat.tim }).then(function (h) {
    if (h.salah) return h.salah;
    if ($('teksChat').value.trim() === teks) $('teksChat').value = '';
  }).catch(function () { return 'Pesan belum terkirim. Coba lagi.'; }).then(function (salah) {
    $('infoChat').textContent = salah || '';
    $('kirimChat').disabled = false;
  });
}

function tutupChat() {
  if ($('chat').open) $('chat').close();
  $('gelembung').hidden = true;
  $('teksChat').value = '';
  chat = { kode: '', isi: [], baru: 0, tim: false };
  gambarChat();
}
