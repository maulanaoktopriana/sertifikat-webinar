/**
 * LOGIKA VERIFIKASI QR SERTIFIKAT (verify.html?code=<qr_token>)
 * Hanya menampilkan informasi aman privasi (tanpa Email, No. WA, dan NIP).
 */
document.addEventListener("DOMContentLoaded", async () => {
  const { client, isConfigured, escapeHtml, formatDateID, safeUrl } = window.SupabaseApp;
  const box = document.getElementById("verify-content");
  const brandTitle = document.getElementById("verify-brand-title");
  const brandLogo = document.getElementById("verify-brand-logo");
  const footerText = document.getElementById("verify-footer");

  if (!isConfigured || !client) {
    box.innerHTML = `
      <div class="text-center py-8">
        <div class="w-16 h-16 mx-auto rounded-full bg-amber-100 text-amber-600 flex items-center justify-center text-2xl font-bold mb-4">!</div>
        <h1 class="text-xl font-bold text-[#1E1B2E]">Konfigurasi Belum Lengkap</h1>
        <p class="text-sm text-[#6B7280] mt-2">Silakan isi SUPABASE_URL dan SUPABASE_ANON_KEY pada <code>js/config.js</code>.</p>
      </div>`;
    return;
  }

  // Muat info branding portal (opsional)
  try {
    const { data: settings } = await client.from("app_settings").select("portal_title, logo_url, footer_text").eq("id", 1).maybeSingle();
    if (settings) {
      if (brandTitle && settings.portal_title) brandTitle.textContent = settings.portal_title;
      if (footerText && settings.footer_text) footerText.textContent = settings.footer_text;
      if (brandLogo && safeUrl(settings.logo_url)) {
        brandLogo.src = safeUrl(settings.logo_url);
        brandLogo.classList.remove("hidden");
      }
    }
  } catch (_) {
    // Abaikan jika gagal memuat branding
  }

  const params = new URLSearchParams(window.location.search);
  const code = (params.get("code") || "").trim();
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidRegex.test(code)) {
    box.innerHTML = `
      <div class="text-center py-6">
        <div class="w-16 h-16 mx-auto rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
          <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </div>
        <span class="status-pill bg-rose-100 text-rose-700">Kode Verifikasi Tidak Valid</span>
        <h1 class="text-xl font-bold text-[#1E1B2E] mt-3">Sertifikat Tidak Ditemukan</h1>
        <p class="text-sm text-[#6B7280] mt-2">Tautan QR Code yang Anda pindai tidak lengkap atau tidak sesuai format token resmi.</p>
      </div>`;
    return;
  }

  try {
    const { data, error } = await client.rpc("verify_certificate", { p_qr_token: code });
    if (error) throw error;

    if (data && data.is_valid) {
      box.innerHTML = `
        <div class="text-center">
          <div class="w-20 h-20 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-4 shadow-sm">
            <svg class="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
          </div>
          <span class="status-pill bg-emerald-100 text-emerald-700">Sertifikat Resmi &amp; Terverifikasi</span>
          <h1 class="text-2xl font-extrabold text-[#1E1B2E] mt-3">${escapeHtml(data.full_name)}</h1>
          <p class="text-sm text-[#6B7280] mt-1">Tercatat sah sebagai peserta pada kegiatan berikut:</p>

          <div class="mt-6 text-left bg-[#F7F6FC] rounded-2xl border border-[#E9E6F7] divide-y divide-[#ECEAF5] overflow-hidden">
            <div class="px-5 py-3.5">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">Nomor Sertifikat</div>
              <div class="text-sm font-bold text-[#4F42B8] mt-0.5 break-all">${escapeHtml(data.certificate_number || "-")}</div>
            </div>
            <div class="px-5 py-3.5">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">Nama Webinar</div>
              <div class="text-sm font-semibold text-[#1E1B2E] mt-0.5">${escapeHtml(data.webinar_title || "-")}</div>
            </div>
            <div class="px-5 py-3.5">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">Tanggal Kegiatan</div>
              <div class="text-sm font-semibold text-[#1E1B2E] mt-0.5">${escapeHtml(formatDateID(data.webinar_date))}</div>
            </div>
            <div class="px-5 py-3.5">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">Unit Kerja / Instansi</div>
              <div class="text-sm font-semibold text-[#1E1B2E] mt-0.5">${escapeHtml(data.work_unit || "-")}</div>
            </div>
          </div>

          <p class="text-xs text-[#6B7280] mt-5">Demi perlindungan privasi, NIP, alamat email, dan nomor WhatsApp tidak ditampilkan di halaman verifikasi publik.</p>
        </div>
      `;
    } else if (data && data.is_pending) {
      box.innerHTML = `
        <div class="text-center py-6">
          <div class="w-16 h-16 mx-auto rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mb-4">
            <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          </div>
          <span class="status-pill status-pending">Menunggu Rilis Panitia</span>
          <h1 class="text-xl font-bold text-[#1E1B2E] mt-3">Dalam Proses Verifikasi</h1>
          <p class="text-sm text-[#6B7280] mt-2">${escapeHtml(data.message || "Sertifikat ini sedang dalam proses verifikasi panitia.")}</p>
        </div>`;
    } else {
      box.innerHTML = `
        <div class="text-center py-6">
          <div class="w-16 h-16 mx-auto rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
            <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg>
          </div>
          <span class="status-pill bg-rose-100 text-rose-700">Tidak Terdaftar</span>
          <h1 class="text-xl font-bold text-[#1E1B2E] mt-3">Sertifikat Tidak Ditemukan</h1>
          <p class="text-sm text-[#6B7280] mt-2">Token verifikasi tidak cocok dengan data sertifikat resmi mana pun.</p>
        </div>`;
    }
  } catch (err) {
    box.innerHTML = `
      <div class="text-center py-6">
        <h1 class="text-xl font-bold text-rose-700">Gagal Memverifikasi</h1>
        <p class="text-sm text-[#6B7280] mt-2">${escapeHtml(window.SupabaseApp.humanizeError(err))}</p>
      </div>`;
  }
});
