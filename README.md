# Pengujian Gitara · Katalog

[Situs uji](https://testing-gitara.github.io/) · [Studio](https://gitaracms.github.io/) · [Skema](data/schema.json)

Skenario pertama memakai preset catalog dari Gitara 79ab2f6 dengan produk dan kontak fiktif. Modul gitara-forms.js disalin dari CLI. Tautan keluar pada widget dinonaktifkan.

1. Hubungkan Studio ke testing-gitara/testing-gitara.github.io, branch main. Jangan menyimpan token ke repo.
2. Periksa menu Produk dan Kontak & Formulir. Stok dan keranjang disembunyikan, meski nilai keduanya masih ada di data.
3. Pilih Growth 01 sebanyak 5. Harga grosir menghasilkan Rp600.000 dan berat 5000 g. Periksa teks pesan tanpa mengirimkannya.
4. Di Uji fitur website, aktifkan Stok dan Keranjang. Coba 9 kemasan varian 3 mm. Stok 8 harus menolak pilihan ini. Coba 2 kemasan lalu tambahkan Color 02. Total Rp365.000, berat 2500 g.
5. Nonaktifkan Harga dan pastikan ringkasan tidak memuat rupiah. Nonaktifkan WhatsApp dan periksa pilihan email.
6. Pulihkan dari repo untuk membatalkan simulasi tab. Perubahan permanen dilakukan di features pada data/schema.json. Setelah deploy, muat ulang situs dan hubungkan ulang Studio.

Panel simulasi menggunakan resolveSchema. Panel ini tidak menulis ke GitHub. Jangan memasukkan data pribadi.
