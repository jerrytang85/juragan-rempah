// Obrolan tertulis di room. Pesan baru menumpang di polling 'lihat'; server hanya menyimpan 50 pesan terakhir di cache.
var chat = { kode: '', isi: [], baru: 0, tim: false }; // isi: [{n, nama, teks, tim}], baru: belum dibaca, tim: kirim ke tim saja
function namaSaya() { return S.nonton || S.pemain[S.saya].nama; }
var LAMA_GELEMBUNG = 8000;
var CEPAT = ['Cepat jalan!', 'Tunggu sebentar', 'Bagus!', 'Saya incar pesanan itu', 'Hati-hati!', 'Semangat!', 'Maaf', 'Good game'];

function chatAkhir(kode) { return chat.kode === kode && chat.isi.length ? chat.isi[chat.isi.length - 1].n : 0; }

// Dipanggil untuk setiap jawaban server yang membawa pesan (lihat panggil() di index.html).
function terimaChat(baru, kode) {
  var pertama = chat.kode !== kode; // baru masuk atau memuat ulang: riwayat tidak dibunyikan
  if (pertama) chat = { kode: kode, isi: [], baru: 0, tim: false };
  var akhir = chatAkhir(kode);
  baru = baru.filter(function (m) { return m.n > akhir; });
  if (!baru.length) return;
  chat.isi = chat.isi.concat(baru).slice(-50);
  var lain = baru.filter(function (m) { return !S || m.nama !== namaSaya(); });
  if (!pertama) baru.slice(-4).forEach(gelembung);
  if (!pertama && lain.length && !$('chat').open) {
    chat.baru += lain.length;
    bunyi('rempah');
  }
  gambarChat();
}

// Pesan melayang di atas meja seperti obrolan Mobile Legends; pesan sendiri juga tampil. Ketukan menembus ke kartu di bawahnya.
function gelembung(m) {
  var li = document.createElement('li'), p = S && !m.nonton && S.pemain.filter(function (p) { return p.nama === m.nama; })[0];
  if (S && S.tim && p) li.className = 't' + p.tim;
  li.innerHTML = (m.tim ? '<i>[Tim]</i> ' : '') + '<b>' + (m.nonton ? '👁 ' : '') + esc(m.nama) + ':</b> ' + esc(m.teks);
  $('gelembung').appendChild(li);
  while ($('gelembung').children.length > 4) $('gelembung').firstChild.remove();
  setTimeout(function () { li.remove(); }, LAMA_GELEMBUNG);
}

function gambarChat() {
  var bisaTim = S && S.tim && !S.nonton && S.fase !== 'lobi', saya = S && namaSaya();
  if (!bisaTim) chat.tim = false;
  document.querySelectorAll('[data-chat]').forEach(function (b) { b.classList.toggle('adaPesan', chat.baru > 0); b.innerHTML = '💬 Chat' + (chat.baru ? ' <span class="angka">' + chat.baru + '</span>' : ''); });
  $('tujuanChat').hidden = !bisaTim;
  $('tujuanChat').textContent = chat.tim ? 'Ke: Tim saja' : 'Ke: Semua';
  $('tujuanChat').classList.toggle('nyala', chat.tim);
  // Terbaru di atas, tepat di bawah kotak tulis, supaya tetap terlihat saat papan ketik HP terbuka.
  isi('isiChat', chat.isi.slice().reverse().map(function (m) { return '<li' + (m.nama === saya ? ' class="saya"' : '') + '><b>' + (m.nonton ? '👁 ' : '') + esc(m.nama) + (m.tim ? ' (tim)' : '') + '</b> ' + esc(m.teks) + '</li>'; }).join('') || '<li>Belum ada pesan.</li>');
}

function bukaChat() {
  chat.baru = 0;
  $('infoChat').textContent = '';
  gambarChat();
  $('chat').showModal(); // di meja fokus ke Tutup (autofocus), supaya papan ketik tidak menutupi pesan cepat
  if (S.fase === 'lobi') $('teksChat').focus();
}

function kirimChat(e) {
  e.preventDefault();
  $('teksChat').focus(); // papan ketik HP tetap terbuka setelah tombol Kirim diketuk
  kirimTeks($('teksChat').value.trim());
}
function kirimTeks(teks, cepat) {
  if (!teks || $('kirimChat').disabled) return;
  $('kirimChat').disabled = true;
  $('infoChat').textContent = 'Mengirim...';
  panggil({ a: 'chat', teks: teks, tim: chat.tim }).then(function (h) {
    if (h.salah) return h.salah;
    if (cepat) $('chat').close(); else if ($('teksChat').value.trim() === teks) $('teksChat').value = '';
  }).catch(function () { return 'Pesan belum terkirim. Coba lagi.'; }).then(function (salah) {
    $('infoChat').textContent = salah || '';
    $('kirimChat').disabled = false;
  });
}

function tutupChat() {
  if ($('chat').open) $('chat').close();
  $('gelembung').innerHTML = '';
  $('teksChat').value = '';
  chat = { kode: '', isi: [], baru: 0, tim: false };
  gambarChat();
}
