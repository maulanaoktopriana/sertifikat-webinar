# Aplikasi Portal Webinar & Generator Sertifikat Otomatis

Arsitektur statis siap *deploy* ke **GitHub Pages** dengan backend **Supabase (PostgreSQL, Auth, Storage, RPC)** — seluruh file terpisah bersih (`HTML`, `CSS`, `JavaScript`, `SQL`, `Workflow`) tanpa *build tool*.

## Struktur Repositori

```text
/
├── index.html                  # Portal publik (Hero pastel, pencarian melayang, grid webinar, modal absensi & survei)
├── admin.html                  # Panel administrator (Login, dashboard, CRUD webinar, editor sertifikat, import/export, survei, master, settings)
├── verify.html                 # Halaman verifikasi QR Code sertifikat (?code=<qr_token>)
├── css/
│   └── style.css               # Design token pastel-lavender, glassmorphism, layout responsif & tabel
├── fonts/
│   └── README.md               # Panduan meletakkan tinos-*.ttf & carlito-*.ttf
├── js/
│   ├── config.js               # SUPABASE_URL & SUPABASE_ANON_KEY
│   ├── supabase-client.js      # Inisialisasi client, helper WIB, escape HTML, toast, kompres WebP
│   ├── app.js                  # Logika portal publik, hero prioritas otomatis, pencarian & absensi
│   ├── admin.js                # Logika panel admin, pagination >1.000 baris, CRUD master/webinar/settings
│   ├── cert-editor.js          # Canvas editor koordinat persentase, drag-and-drop & simulasi nama panjang
│   ├── pdf-generator.js        # Render canvas A4 Landscape resolusi tinggi + auto-shrink + QR + jsPDF
│   ├── excel-handler.js        # SheetJS import (column mapper, string NIP/WA, chunk 200, undo batch) & export
│   ├── survey.js               # Modal survei publik, builder pertanyaan admin & grafik Chart.js
│   └── verify.js               # Logika verify.html
├── supabase/
│   └── schema.sql              # Skema lengkap, RLS, RPC SECURITY DEFINER, trigger & Storage policies
└── .github/
    └── workflows/
        └── supabase-keepalive.yml  # Cron ping tiap 3 hari agar Supabase Free Tier tidak pause
```

## Langkah Instalasi & Deployment

### 1. Siapkan Proyek Supabase
1. Buat proyek baru di [Supabase](https://supabase.com/).
2. Buka **SQL Editor** → tempel seluruh isi `supabase/schema.sql` → klik **Run**.
3. Buka **Authentication → Providers / Sign In** → **nonaktifkan Public Sign Up** agar tidak sembarang orang bisa mendaftar sebagai admin.
4. Buka **Authentication → Users → Add User** → buat minimal 1 akun Administrator (Email + Password). Bisa menambah lebih dari 1 akun admin (role setara).
5. Verifikasi 3 bucket di menu **Storage**: `webinar-covers`, `certificate-templates`, dan `portal-assets` sudah berstatus **Public**.
   - Untuk memastikan canvas PDF bebas error CORS saat memuat gambar latar dari `certificate-templates`, Supabase Storage secara default mengirim `Access-Control-Allow-Origin: *` untuk bucket publik. Pastikan URL gambar menggunakan domain publik Supabase (`.../storage/v1/object/public/certificate-templates/...`).

### 2. Hubungkan Konfigurasi Frontend
1. Buka `js/config.js`.
2. Isi `SUPABASE_URL` dan `SUPABASE_ANON_KEY` (dari **Project Settings → API** di Dashboard Supabase).

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://NAMA_PROYEK.supabase.co",
  SUPABASE_ANON_KEY: "ANON_PUBLIC_KEY_ANDA",
  ...
};
```

> Jangan pernah menaruh `service_role` key di kode frontend!

### 3. (Opsional tapi Disarankan) Font Lokal untuk PDF
Unduh font **Tinos** (`tinos-regular.ttf`, `tinos-bold.ttf`) dan **Carlito** (`carlito-regular.ttf`, `carlito-bold.ttf`) lalu letakkan di dalam folder `fonts/` sesuai panduan `fonts/README.md`.

### 4. Deploy ke GitHub Pages
1. Push seluruh isi folder ini ke repositori GitHub Anda (branch `main`).
2. Buka **Settings → Pages** → pilih **Deploy from a branch** → Branch `main`, folder `/ (root)`.
3. Buka **Settings → Secrets and variables → Actions** → tambahkan dua Repository Secrets berikut untuk mengaktifkan workflow keepalive:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
4. Setelah aktif, akses:
   - Portal Publik: `https://<username>.github.io/<repo>/`
   - Panel Admin: `https://<username>.github.io/<repo>/admin.html`
   - Verifikasi QR: `https://<username>.github.io/<repo>/verify.html?code=<qr_token>`

## Catatan Keamanan Penting
- Tabel `attendances`, `import_batches`, dan `survey_responses` tertutup penuh dari akses langsung `anon`.
- Seluruh pencarian sertifikat, submit absensi, submit survei, dan verifikasi QR berjalan melalui fungsi PostgreSQL RPC (`SECURITY DEFINER`) yang sudah divalidasi di sisi server.
- Pencarian publik menolak input kosong, `-`, `0`, atau NIP di bawah 8 digit untuk mencegah kebocoran data peserta Non-ASN.
- `verify.html` hanya menampilkan Status Validitas, Nomor Sertifikat, Nama Lengkap, Nama & Tanggal Webinar, dan Unit Kerja (tanpa Email, No. WhatsApp, maupun NIP).
