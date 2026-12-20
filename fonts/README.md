# Panduan Font Lokal untuk Konsistensi PDF

Untuk memastikan font **Times New Roman (`Tinos`)** dan **Calibri (`Carlito`)** ter-render secara presisi dan identik di Android, iOS, macOS, dan Windows saat pengguna mengunduh sertifikat PDF, letakkan 4 berkas font TTF berlisensi terbuka berikut di dalam folder `fonts/` ini:

- `tinos-regular.ttf` (pengganti metrik identik *Times New Roman Regular*)
- `tinos-bold.ttf` (pengganti metrik identik *Times New Roman Bold*)
- `carlito-regular.ttf` (pengganti metrik identik *Calibri Regular*)
- `carlito-bold.ttf` (pengganti metrik identik *Calibri Bold*)

Sumber resmi:
- Unduh **Tinos** dan **Carlito** dari halaman resmi Google Fonts (`fonts.google.com`) atau repositori resmi `google/fonts`, lalu ganti nama berkasnya sesuai daftar di atas.

> **Catatan Fallback:** Apabila berkas `.ttf` lokal di folder ini belum tersedia, aplikasi tetap berjalan normal dengan memuat `Tinos` dan `Carlito` melalui CDN Google Fonts sebagai cadangan otomatis.
