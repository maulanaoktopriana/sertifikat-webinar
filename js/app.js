/**
 * LOGIKA PORTAL PUBLIK (index.html)
 * Hero prioritas otomatis, pencarian melayang, grid webinar, form absensi & survei.
 */
document.addEventListener("DOMContentLoaded", async () => {
  const {
    client, isConfigured, escapeHtml, safeUrl, formatDateID,
    getAttendanceWindowStatus, renderStars, buildWaLink, showToast, humanizeError
  } = window.SupabaseApp;

  const DEFAULT_PRIMARY_LOGO = "https://i.ibb.co.com/fdDSwKTR/LAMBANG-KABUPATEN-CIAMIS-svg.png";
  const BERAKHLAK_LOGO_URL = "https://i.ibb.co/8gvZhhmY/Logo-Ber-AKHLAK.png";
  const BERAKHLAK_LOGO_FALLBACK = "https://i.ibb.co.com/8gvZhhmY/Logo-Ber-AKHLAK.png";

  const state = {
    settings: null,
    webinars: [],
    ratings: {},
    statuses: [],
    ranks: [],
    units: [],
    activeFilter: "all",
    heroWebinar: null
  };

  function getTodayWIBDate() {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const m = {}; parts.forEach((p) => { m[p.type] = p.value; });
    return `${m.year}-${m.month}-${m.day}`;
  }

  /** Urutan Prioritas Hero Otomatis: (1) Live/Berlangsung -> (2) Terdekat Akan Datang -> (3) Terakhir Selesai */
  function pickHeroWebinar(list) {
    if (!list || list.length === 0) return null;
    const today = getTodayWIBDate();
    const live = list.filter((w) => {
      const st = getAttendanceWindowStatus(w);
      return st.state === "open" || w.webinar_date === today;
    }).sort((a, b) => a.webinar_date.localeCompare(b.webinar_date));
    if (live.length > 0) return live[0];

    const upcoming = list.filter((w) => w.webinar_date > today)
      .sort((a, b) => a.webinar_date.localeCompare(b.webinar_date));
    if (upcoming.length > 0) return upcoming[0];

    const past = list.filter((w) => w.webinar_date <= today)
      .sort((a, b) => b.webinar_date.localeCompare(a.webinar_date));
    return past[0] || list[0];
  }

  function applySettings() {
    const s = state.settings || {};
    const title = s.portal_title || "Portal Webinar & Sertifikat";
    document.title = title;
    const navTitle = document.getElementById("nav-portal-title");
    if (navTitle) navTitle.textContent = title;
    const footerTitle = document.getElementById("footer-text");
    if (footerTitle) footerTitle.textContent = s.footer_text || `© 2026 ${title}`;
    const logo1 = document.getElementById("nav-logo-primary");
    const fallback = document.getElementById("nav-logo-fallback");
    const primaryLogoSrc = safeUrl(s.logo_url) || DEFAULT_PRIMARY_LOGO;
    if (logo1 && primaryLogoSrc) {
      logo1.src = primaryLogoSrc;
      logo1.classList.remove("hidden");
      if (fallback) fallback.classList.add("hidden");
      logo1.addEventListener("error", () => {
        if (!logo1.dataset.retried && logo1.src !== DEFAULT_PRIMARY_LOGO) {
          logo1.dataset.retried = "1";
          logo1.src = DEFAULT_PRIMARY_LOGO;
        }
      });
    }
    const logo2 = document.getElementById("nav-logo-secondary");
    if (logo2 && safeUrl(s.secondary_logo_url)) {
      logo2.src = safeUrl(s.secondary_logo_url);
      logo2.classList.remove("hidden");
    }
  }

  function renderHero() {
    const w = state.heroWebinar;
    const heroBox = document.getElementById("hero-dynamic");
    if (!heroBox) return;

    if (!w) {
      heroBox.innerHTML = `
        <div class="text-center py-12 max-w-2xl mx-auto">
          <div class="hero-berakhlak-wrap mb-3 flex justify-center">
            <img src="${escapeHtml(BERAKHLAK_LOGO_URL)}" alt="Logo BerAKHLAK" class="hero-berakhlak-logo" />
          </div>
          <span class="status-pill bg-white/80 text-[#4F42B8] mb-3">${escapeHtml(state.settings?.portal_tagline || "Portal Webinar Resmi")}</span>
          <h1 class="text-3xl sm:text-5xl font-extrabold text-[#141414] leading-tight">${escapeHtml(state.settings?.portal_title || "Portal Webinar & Sertifikat")}</h1>
          <p class="text-sm sm:text-base text-[#374151] mt-4">Belum ada jadwal webinar yang dipublikasikan saat ini. Gunakan bilah pencarian di bawah jika Anda ingin mengunduh sertifikat dari kegiatan sebelumnya.</p>
        </div>
      `;
      const emptyLogo = heroBox.querySelector(".hero-berakhlak-logo");
      if (emptyLogo) {
        emptyLogo.addEventListener("error", () => {
          if (!emptyLogo.dataset.retried) {
            emptyLogo.dataset.retried = "1";
            emptyLogo.src = BERAKHLAK_LOGO_FALLBACK;
          }
        });
      }
      return;
    }

    const win = getAttendanceWindowStatus(w);
    const certBadge = w.is_certificate_published ? "Tersedia" : "Verifikasi Panitia";
    const coverSrc = safeUrl(w.cover_url);
    const actionButtons = [];

    if (win.state === "open") {
      actionButtons.push(`
        <button type="button" id="hero-btn-attend" class="btn-pill-primary px-7 py-3 text-sm inline-flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          <span>Isi Absensi</span>
        </button>
      `);
    }
    const linkSpecs = [
      { url: safeUrl(w.zoom_url), label: "Gabung Zoom" },
      { url: safeUrl(w.youtube_url), label: "YouTube" },
      { url: safeUrl(w.material_url), label: "Materi" },
      { url: safeUrl(w.qna_url), label: "QnA" },
      { url: safeUrl(w.vbg_url), label: "Virtual BG" }
    ];
    linkSpecs.forEach((lk) => {
      if (!lk.url) return;
      actionButtons.push(`
        <a href="${escapeHtml(lk.url)}" target="_blank" rel="noopener noreferrer" class="btn-pill-soft px-5 py-2.5 text-sm inline-flex items-center gap-1.5">
          <span>${escapeHtml(lk.label)}</span>
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
        </a>
      `);
    });

    heroBox.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        <!-- Kiri: Cover Hero Persegi Panjang 4:5 Bercahaya + Floating Badges -->
        <div class="lg:col-span-5 flex justify-center">
          <div class="hero-circle-stage">
            <div class="floating-badge floating-badge-sm badge-white badge-pos-1" title="Edukasi">
              <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path d="M10.394 2.08a1 1 0 00-.788 0l-7 3a1 1 0 000 1.84L5.25 8.051a.999.999 0 01.356-.257l4-1.714a1 1 0 11.788 1.838L7.667 9.088l1.94.831a1 1 0 00.787 0l7-3a1 1 0 000-1.838l-7-3z"/><path d="M3.31 9.397L5 10.12v4.102a8.969 8.969 0 00-1.05-.174 1 1 0 01-.89-.89 11.115 11.115 0 01.25-3.762zM9.3 16.573A9.026 9.026 0 007 14.935v-3.957l1.818.78a3 3 0 002.364 0l5.508-2.361a11.026 11.026 0 01.25 3.762 1 1 0 01-.89.89 8.968 8.968 0 00-5.35 2.524 1 1 0 01-1.4 0z"/></svg>
            </div>
            <div class="floating-badge floating-badge-sm badge-gold badge-pos-2" title="Rating Tinggi">
              <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>
            </div>
            <div class="floating-badge badge-coral badge-pos-3" title="Materi & Presensi">
              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            </div>
            <div class="floating-badge badge-periwinkle badge-pos-4" title="Sertifikat Digital">
              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </div>
            <div class="floating-badge badge-violet badge-pos-5" title="Verifikasi QR">
              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"/></svg>
            </div>
            <div class="floating-badge floating-badge-sm badge-coral badge-pos-6" title="Live Streaming">
              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
            </div>
            <div class="hero-circle-ring">
              <div class="hero-circle-inner">
                ${coverSrc ? `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(w.title)}" />` : `
                  <div class="text-center p-6">
                    <svg class="w-16 h-16 mx-auto text-[#6153CE]/70 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                    <p class="text-xs font-bold text-[#4F42B8]">${escapeHtml(formatDateID(w.webinar_date))}</p>
                  </div>
                `}
              </div>
            </div>
          </div>
        </div>

        <!-- Kanan: Logo BerAKHLAK, Judul Tebal, 3 Info Berikon, Deskripsi, Tombol Pill -->
        <div class="lg:col-span-7 text-center lg:text-left">
          <div class="hero-berakhlak-wrap mb-3 flex justify-center lg:justify-start">
            <img
              src="${escapeHtml(BERAKHLAK_LOGO_URL)}"
              alt="Logo BerAKHLAK"
              class="hero-berakhlak-logo"
            />
          </div>
          <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/75 border border-white text-xs font-bold text-[#4F42B8] mb-3 shadow-sm">
            <span class="w-2 h-2 rounded-full ${win.state === "open" ? "bg-emerald-500 animate-pulse" : "bg-[#6153CE]"}"></span>
            <span>${win.state === "open" ? "Webinar Berlangsung / Presensi Dibuka" : "Webinar Pilihan"}</span>
          </div>
          <h1 class="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-[#141414] leading-[1.15] tracking-tight">${escapeHtml(w.title)}</h1>
          ${w.short_description ? `<p class="text-sm sm:text-base text-[#374151] mt-3.5 max-w-2xl mx-auto lg:mx-0 leading-relaxed">${escapeHtml(w.short_description)}</p>` : ""}

          <!-- 3 Ringkasan Info Berikon (gaya referensi) -->
          <div class="grid grid-cols-3 gap-3 sm:gap-5 mt-6 max-w-xl mx-auto lg:mx-0">
            <div class="text-center">
              <div class="text-[11px] sm:text-xs font-bold text-[#141414]">Tanggal</div>
              <svg class="w-5 h-5 mx-auto my-1.5 text-[#1E1B2E]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              <div class="text-[11px] sm:text-xs font-medium text-[#374151] leading-tight">${escapeHtml(formatDateID(w.webinar_date))}</div>
            </div>
            <div class="text-center">
              <div class="text-[11px] sm:text-xs font-bold text-[#141414]">Status Absensi</div>
              <svg class="w-5 h-5 mx-auto my-1.5 text-[#1E1B2E]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              <div class="text-[11px] sm:text-xs font-semibold ${win.state === "open" ? "text-emerald-700" : "text-[#4B5563]"} leading-tight">${escapeHtml(win.label)}</div>
            </div>
            <div class="text-center">
              <div class="text-[11px] sm:text-xs font-bold text-[#141414]">Sertifikat</div>
              <svg class="w-5 h-5 mx-auto my-1.5 text-[#1E1B2E]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"/></svg>
              <div class="text-[11px] sm:text-xs font-medium text-[#374151] leading-tight">${escapeHtml(certBadge)}</div>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 mt-7">
            ${actionButtons.join("")}
          </div>
        </div>
      </div>
    `;

    const berakhlakImg = heroBox.querySelector(".hero-berakhlak-logo");
    if (berakhlakImg) {
      berakhlakImg.addEventListener("error", () => {
        if (!berakhlakImg.dataset.retried) {
          berakhlakImg.dataset.retried = "1";
          berakhlakImg.src = BERAKHLAK_LOGO_FALLBACK;
        }
      });
    }

    const attendBtn = heroBox.querySelector("#hero-btn-attend");
    if (attendBtn) attendBtn.addEventListener("click", () => openAttendanceModal(w));
  }

  function renderWebinarGrid() {
    const grid = document.getElementById("webinar-grid");
    const countEl = document.getElementById("webinar-count");
    if (!grid) return;

    const today = getTodayWIBDate();
    const filtered = state.webinars.filter((w) => {
      const win = getAttendanceWindowStatus(w);
      if (state.activeFilter === "live") return win.state === "open" || w.webinar_date === today;
      if (state.activeFilter === "done") return win.state === "closed" && w.webinar_date <= today;
      return true;
    });

    if (countEl) countEl.textContent = filtered.length;

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="col-span-full text-center py-12 bg-[#FAF9FE] border border-dashed border-[#DCD6F7] rounded-2xl text-sm text-[#6B7280]">Belum ada webinar pada kategori ini.</div>`;
      return;
    }

    grid.innerHTML = filtered.map((w) => {
      const rInfo = state.ratings[w.id] || { avg_rating: 0, total_responses: 0 };
      const win = getAttendanceWindowStatus(w);
      const coverSrc = safeUrl(w.cover_url);
      const matUrl = safeUrl(w.material_url);
      const ytUrl = safeUrl(w.youtube_url);
      return `
        <article class="webinar-card">
          <div class="webinar-cover-wrap">
            ${coverSrc ? `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(w.title)}" loading="lazy" />` : `
              <div class="w-full h-full flex items-center justify-center bg-[#F7F6FC] text-[#6153CE]/60">
                <svg class="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
              </div>
            `}
            <span class="absolute top-3 left-3 z-10 status-pill ${win.state === "open" ? "status-open" : win.state === "upcoming" ? "status-upcoming" : "bg-white/95 text-[#4B5563] border border-[#E9E6F7]"} shadow-sm">${escapeHtml(win.label)}</span>
          </div>
          <div class="p-4 flex flex-col flex-1">
            <h3 class="text-[15px] font-bold text-[#141414] leading-snug line-clamp-2">${escapeHtml(w.title)}</h3>
            <p class="text-xs text-[#6B7280] mt-1">${escapeHtml(formatDateID(w.webinar_date))}</p>
            <div class="flex items-center gap-1.5 mt-2.5">
              ${renderStars(rInfo.avg_rating, "w-3.5 h-3.5")}
              <span class="text-[11px] font-semibold text-[#6B7280]">${rInfo.total_responses > 0 ? `${Number(rInfo.avg_rating).toFixed(1)} (${rInfo.total_responses})` : "Belum ada ulasan"}</span>
            </div>
            <div class="flex flex-wrap gap-1.5 mt-auto pt-4">
              ${win.state === "open" ? `<button type="button" data-open-attend="${w.id}" class="px-3 py-1.5 rounded-full text-[11px] font-bold bg-[#6153CE] text-white hover:bg-[#4F42B8]">Absensi</button>` : ""}
              ${matUrl ? `<a href="${escapeHtml(matUrl)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[#F7F6FC] text-[#374151] hover:bg-[#EEECFC] hover:text-[#4F42B8]">Materi</a>` : ""}
              ${ytUrl ? `<a href="${escapeHtml(ytUrl)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[#FFF0EE] text-[#C2410C] hover:bg-[#FFE2DE]">Rekaman</a>` : ""}
              <button type="button" data-focus-search class="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[#EEECFC] text-[#4F42B8] hover:bg-[#E0DCFA]">Sertifikat</button>
              <button type="button" data-open-survey="${w.id}" class="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[#F7F6FC] text-[#374151] hover:bg-[#EEECFC]">Survei</button>
            </div>
          </div>
        </article>
      `;
    }).join("");

    grid.querySelectorAll("[data-open-attend]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = state.webinars.find((x) => String(x.id) === btn.dataset.openAttend);
        if (w) openAttendanceModal(w);
      });
    });
    grid.querySelectorAll("[data-open-survey]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = state.webinars.find((x) => String(x.id) === btn.dataset.openSurvey);
        if (w) window.SurveyModule.openPublicSurveyModal({ webinar: w, onCompleted: refreshRatings });
      });
    });
    grid.querySelectorAll("[data-focus-search]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sInput = document.getElementById("cert-search-input");
        if (sInput) {
          sInput.scrollIntoView({ behavior: "smooth", block: "center" });
          setTimeout(() => sInput.focus(), 350);
        }
      });
    });
  }

  /** Pencarian Sertifikat via RPC search_certificates (anti-bocor Non-ASN) */
  async function handleSearch(e) {
    if (e) e.preventDefault();
    const input = document.getElementById("cert-search-input");
    const resultBox = document.getElementById("cert-search-results");
    if (!input || !resultBox) return;

    const raw = input.value.trim();
    const isEmail = raw.includes("@");
    const strippedDigits = raw.replace(/[^0-9]/g, "");

    if (!raw || ["-", "--", "0", "00"].includes(raw) || (!isEmail && (strippedDigits.length < 8 || /^0+$/.test(strippedDigits)))) {
      resultBox.innerHTML = `
        <div class="mt-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-medium">
          Masukkan <strong>NIP lengkap</strong> (tanpa spasi/strip) untuk ASN, atau <strong>alamat Email lengkap</strong> yang digunakan saat presensi. Input kosong, <code>-</code>, <code>0</code>, atau angka pendek tidak diperbolehkan demi menjaga privasi peserta.
        </div>`;
      return;
    }

    resultBox.innerHTML = `<div class="mt-5 flex items-center justify-center gap-2 text-sm text-[#6B7280] py-4"><span class="spinner-indigo"></span><span>Mencari data sertifikat Anda...</span></div>`;

    try {
      const { data, error } = await client.rpc("search_certificates", { p_query: raw });
      if (error) throw error;

      if (!data || data.length === 0) {
        const helpText = state.settings?.help_contact_text || "Hubungi panitia jika Anda merasa sudah mengisi presensi namun data belum muncul.";
        const waHref = buildWaLink(state.settings?.help_whatsapp, `Halo panitia, saya ingin menanyakan sertifikat webinar untuk pencarian: ${raw}`);
        resultBox.innerHTML = `
          <div class="mt-4 p-5 rounded-2xl bg-[#FAF9FE] border border-[#E9E6F7] text-center space-y-2">
            <p class="text-sm font-bold text-[#1E1B2E]">Data presensi / sertifikat tidak ditemukan</p>
            <p class="text-xs text-[#6B7280] max-w-lg mx-auto">${escapeHtml(helpText)}</p>
            ${waHref ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 mt-2 btn-pill-soft px-4 py-2 text-xs text-emerald-700 border-emerald-200 hover:border-emerald-400">Hubungi Panitia via WhatsApp</a>` : ""}
          </div>`;
        return;
      }

      const helpText = state.settings?.help_contact_text || "";
      const waHref = buildWaLink(state.settings?.help_whatsapp, `Halo panitia, saya ingin menanyakan status verifikasi sertifikat atas pencarian: ${raw}`);

      resultBox.innerHTML = `
        <div class="mt-5 space-y-3">
          <div class="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Ditemukan <strong class="text-[#1E1B2E]">${data.length}</strong> riwayat presensi yang cocok (ditampilkan apa adanya).</span>
            <button type="button" id="btn-clear-results" class="text-[#6153CE] font-semibold hover:underline">Tutup hasil</button>
          </div>
          ${data.map((row, idx) => `
            <div class="p-4 rounded-2xl border border-[#E9E6F7] bg-[#FAF9FE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-extrabold text-[#1E1B2E]">${escapeHtml(row.full_name)}</span>
                  ${row.is_certificate_published
                    ? `<span class="status-pill status-published">Siap Diunduh</span>`
                    : `<span class="status-pill status-pending">Sertifikat sedang dalam proses verifikasi panitia</span>`}
                </div>
                <p class="text-xs font-semibold text-[#4F42B8]">${escapeHtml(row.webinar_title)}</p>
                ${row.is_certificate_published && row.certificate_number ? `
                  <div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#6B7280]">
                    <span><strong>No.:</strong> ${escapeHtml(row.certificate_number)}</span>
                  </div>
                ` : ""}
                ${!row.is_certificate_published ? `
                  <div class="pt-1.5 text-[11px] text-[#9A4E33] flex flex-wrap items-center gap-2">
                    <span>${escapeHtml(helpText || "Silakan hubungi panitia untuk informasi jadwal rilis.")}</span>
                    ${waHref ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="font-bold underline text-emerald-700">WhatsApp Panitia</a>` : ""}
                  </div>
                ` : ""}
              </div>
              <div class="flex flex-wrap items-center gap-2 flex-shrink-0">
                ${row.is_certificate_published ? `
                  <button type="button" data-preview-idx="${idx}" class="btn-pill-soft px-4 py-2 text-xs">Preview</button>
                  <button type="button" data-download-idx="${idx}" class="btn-pill-primary px-4 py-2 text-xs">Unduh PDF</button>
                ` : ""}
                <button type="button" data-survey-idx="${idx}" class="px-3.5 py-2 rounded-full text-xs font-semibold bg-white border border-[#E2DEF2] text-[#374151] hover:border-[#6153CE]">Isi Survei</button>
              </div>
            </div>
          `).join("")}
        </div>
      `;

      resultBox.querySelector("#btn-clear-results")?.addEventListener("click", () => { resultBox.innerHTML = ""; input.value = ""; });

      resultBox.querySelectorAll("[data-preview-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const row = data[Number(btn.dataset.previewIdx)];
          window.CertPDF.openCertificatePreviewModal({
            bgUrl: row.cert_bg_url,
            layout: row.cert_layout,
            record: row,
            enableQr: Boolean(row.enable_qr),
            webinarTitle: row.webinar_title
          });
        });
      });

      resultBox.querySelectorAll("[data-download-idx]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const row = data[Number(btn.dataset.downloadIdx)];
          const orig = btn.innerHTML;
          btn.disabled = true;
          btn.innerHTML = '<span class="spinner-sm"></span>';
          try {
            await window.CertPDF.downloadCertificatePdf({
              bgUrl: row.cert_bg_url,
              layout: row.cert_layout,
              record: row,
              enableQr: Boolean(row.enable_qr),
              webinarTitle: row.webinar_title
            });
            showToast("Sertifikat PDF berhasil diunduh!", "success");
          } catch (err) {
            showToast(humanizeError(err), "error");
          } finally {
            btn.disabled = false;
            btn.innerHTML = orig;
          }
        });
      });

      resultBox.querySelectorAll("[data-survey-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const row = data[Number(btn.dataset.surveyIdx)];
          window.SurveyModule.openPublicSurveyModal({
            webinar: { id: row.webinar_id, title: row.webinar_title },
            attendanceId: row.attendance_id,
            prefillIdentifier: raw,
            onCompleted: refreshRatings
          });
        });
      });
    } catch (err) {
      resultBox.innerHTML = `<div class="mt-4 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">${escapeHtml(humanizeError(err))}</div>`;
    }
  }

  /** Modal Form Absensi Publik (Validasi dinamis ASN / Non-ASN + Combobox Unit + Konfirmasi + Survei Pasca Submit) */
  function openAttendanceModal(webinar) {
    const existing = document.getElementById("attendance-modal");
    if (existing) existing.remove();

    const statusOptions = state.statuses.length
      ? state.statuses.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join("")
      : `<option value="PNS">PNS</option><option value="PPPK">PPPK</option><option value="Non-ASN / Honorer">Non-ASN / Honorer</option><option value="Umum">Umum</option>`;

    const rankOptions = state.ranks.map((r) => `<option value="${escapeHtml(r.name)}">${escapeHtml(r.name)}</option>`).join("");

    const modal = document.createElement("div");
    modal.id = "attendance-modal";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-panel max-w-2xl">
        <div class="flex items-center justify-between px-5 py-4 border-b border-[#E9E6F7]">
          <div>
            <h3 class="text-lg font-bold text-[#1E1B2E]">Formulir Presensi Peserta</h3>
            <p class="text-xs text-[#6B7280] mt-0.5">${escapeHtml(webinar.title)}</p>
          </div>
          <button type="button" data-close class="w-9 h-9 rounded-full bg-[#F7F6FC] font-bold text-lg text-[#4B5563]">×</button>
        </div>

        <form id="att-form" class="p-5 overflow-y-auto flex-1 space-y-4 text-sm">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label class="block sm:col-span-2">
              <span class="text-xs font-bold text-[#374151]">Nama Lengkap &amp; Gelar <span class="text-rose-500">*</span></span>
              <input id="af-name" required type="text" placeholder="Contoh: Budi Santoso, S.Kom., M.T." class="form-input mt-1" />
            </label>
            <label class="block sm:col-span-2">
              <span class="text-xs font-bold text-[#374151]">Status Kepegawaian <span class="text-rose-500">*</span></span>
              <select id="af-status" required class="form-input mt-1">
                <option value="">— Pilih Status Kepegawaian —</option>
                ${statusOptions}
              </select>
            </label>
            <label class="block" id="af-nip-wrap">
              <span class="text-xs font-bold text-[#374151]">NIP (18 digit) <span id="af-nip-req" class="text-rose-500 hidden">*</span></span>
              <input id="af-nip" type="text" inputmode="numeric" placeholder="Kosongkan jika Non-ASN" class="form-input mt-1" />
            </label>
            <label class="block" id="af-rank-wrap">
              <span class="text-xs font-bold text-[#374151]">Pangkat / Golongan <span id="af-rank-req" class="text-rose-500 hidden">*</span></span>
              <select id="af-rank" class="form-input mt-1">
                <option value="">— Pilih Pangkat/Golongan —</option>
                ${rankOptions}
              </select>
            </label>
            <label class="block">
              <span class="text-xs font-bold text-[#374151]">Jabatan <span id="af-jab-req" class="text-rose-500 hidden">*</span></span>
              <input id="af-position" type="text" placeholder="Opsional untuk Non-ASN / Umum" class="form-input mt-1" />
            </label>
            <div class="block relative">
              <span class="text-xs font-bold text-[#374151]">Unit Kerja / Instansi <span id="af-unit-req" class="text-rose-500 hidden">*</span></span>
              <input id="af-unit" type="text" autocomplete="off" placeholder="Ketik untuk mencari atau tulis baru..." class="form-input mt-1" />
              <div id="af-unit-dropdown" class="combobox-menu hidden"></div>
            </div>
            <label class="block">
              <span class="text-xs font-bold text-[#374151]">Alamat Email <span class="text-rose-500">*</span></span>
              <input id="af-email" required type="email" placeholder="nama@email.com" class="form-input mt-1" />
            </label>
            <label class="block">
              <span class="text-xs font-bold text-[#374151]">No. WhatsApp <span class="text-rose-500">*</span></span>
              <input id="af-wa" required type="text" inputmode="tel" placeholder="081234567890" class="form-input mt-1" />
            </label>
          </div>
          <p class="text-[11px] text-[#6B7280]">Data NIP dan Nomor WhatsApp disimpan sebagai teks agar digit dan angka <code>0</code> di depan tetap utuh. Waktu pengisian dicatat otomatis oleh server dalam zona WIB.</p>
        </form>

        <div class="flex items-center justify-end gap-2 px-5 py-4 border-t border-[#E9E6F7] bg-[#FAF9FE]">
          <button type="button" data-close class="btn-pill-soft px-5 py-2.5 text-sm">Batal</button>
          <button type="submit" form="att-form" id="af-submit-btn" class="btn-pill-primary px-6 py-2.5 text-sm">Kirim Presensi</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));

    const statusSel = modal.querySelector("#af-status");
    const nipInput = modal.querySelector("#af-nip");
    const rankSel = modal.querySelector("#af-rank");
    const posInput = modal.querySelector("#af-position");
    const unitInput = modal.querySelector("#af-unit");
    const unitDrop = modal.querySelector("#af-unit-dropdown");

    // Aturan dinamis berdasarkan Master Status Kepegawaian
    statusSel.addEventListener("change", () => {
      const rule = state.statuses.find((s) => s.name === statusSel.value);
      const reqNip = Boolean(rule?.wajib_nip);
      const reqRank = Boolean(rule?.wajib_pangkat);
      const reqJabUnit = Boolean(rule?.wajib_jabatan_unit);
      nipInput.required = reqNip;
      rankSel.required = reqRank;
      posInput.required = reqJabUnit;
      unitInput.required = reqJabUnit;
      modal.querySelector("#af-nip-req").classList.toggle("hidden", !reqNip);
      modal.querySelector("#af-rank-req").classList.toggle("hidden", !reqRank);
      modal.querySelector("#af-jab-req").classList.toggle("hidden", !reqJabUnit);
      modal.querySelector("#af-unit-req").classList.toggle("hidden", !reqJabUnit);
    });

    // Searchable combobox Unit Kerja
    function renderUnitOptions(filter) {
      const q = String(filter || "").toLowerCase().trim();
      const matches = state.units.filter((u) => !q || u.name.toLowerCase().includes(q)).slice(0, 40);
      if (matches.length === 0) { unitDrop.classList.add("hidden"); return; }
      unitDrop.innerHTML = matches.map((u) => `<div class="combobox-option" data-val="${escapeHtml(u.name)}">${escapeHtml(u.name)}</div>`).join("");
      unitDrop.classList.remove("hidden");
      unitDrop.querySelectorAll(".combobox-option").forEach((opt) => {
        opt.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          unitInput.value = opt.dataset.val;
          unitDrop.classList.add("hidden");
        });
      });
    }
    unitInput.addEventListener("focus", () => renderUnitOptions(unitInput.value));
    unitInput.addEventListener("input", () => renderUnitOptions(unitInput.value));
    unitInput.addEventListener("blur", () => setTimeout(() => unitDrop.classList.add("hidden"), 150));

    // Konfirmasi sebelum submit + proteksi klik ganda
    modal.querySelector("#att-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const payload = {
        p_webinar_id: webinar.id,
        p_full_name: modal.querySelector("#af-name").value.trim(),
        p_employment_status: statusSel.value,
        p_nip: nipInput.value.trim() || null,
        p_rank_grade: rankSel.value || null,
        p_position: posInput.value.trim() || null,
        p_work_unit: unitInput.value.trim() || null,
        p_email: modal.querySelector("#af-email").value.trim(),
        p_whatsapp: modal.querySelector("#af-wa").value.trim()
      };

      const conf = document.createElement("div");
      conf.className = "modal-backdrop !z-[70]";
      conf.innerHTML = `
        <div class="modal-panel max-w-md p-6 text-center space-y-4">
          <div class="w-12 h-12 mx-auto rounded-full bg-[#EEECFC] text-[#6153CE] flex items-center justify-center font-extrabold text-xl">?</div>
          <div>
            <h4 class="text-base font-bold text-[#1E1B2E]">Konfirmasi Data Presensi</h4>
            <p class="text-xs text-[#6B7280] mt-1">Pastikan ejaan nama dan gelar sudah benar sebelum disimpan ke sertifikat:</p>
            <div class="mt-3 p-3 rounded-xl bg-[#F7F6FC] border border-[#E9E6F7] text-sm font-bold text-[#1E1B2E]">${escapeHtml(payload.p_full_name)}</div>
          </div>
          <div class="flex items-center justify-center gap-2.5">
            <button type="button" id="cf-cancel" class="btn-pill-soft px-5 py-2 text-xs">Perbaiki Dulu</button>
            <button type="button" id="cf-ok" class="btn-pill-primary px-6 py-2 text-xs inline-flex items-center gap-2">Ya, Simpan Presensi</button>
          </div>
        </div>`;
      document.body.appendChild(conf);

      conf.querySelector("#cf-cancel").addEventListener("click", () => conf.remove());
      conf.querySelector("#cf-ok").addEventListener("click", async (ev) => {
        const okBtn = ev.currentTarget;
        okBtn.disabled = true;
        okBtn.innerHTML = '<span class="spinner-sm"></span><span>Menyimpan...</span>';
        try {
          const { data, error } = await client.rpc("submit_attendance", payload);
          if (error) throw error;
          if (!data || !data.success) throw new Error((data && data.error) || "Gagal menyimpan presensi.");

          conf.remove();
          close();
          showToast("Presensi berhasil tercatat!", "success");

          const searchKey = payload.p_nip && payload.p_nip.replace(/[^0-9]/g, "").length >= 8
            ? payload.p_nip.replace(/[^0-9]/g, "")
            : payload.p_email;

          const goToCert = () => {
            const si = document.getElementById("cert-search-input");
            if (si) {
              si.value = searchKey;
              si.scrollIntoView({ behavior: "smooth", block: "center" });
              handleSearch();
            }
          };

          // Alur pasca-submit: tawarkan survei kepuasan dengan tombol lewati ke sertifikat
          window.SurveyModule.openPublicSurveyModal({
            webinar,
            attendanceId: data.attendance_id,
            prefillIdentifier: searchKey,
            allowSkipToCert: true,
            onSkip: goToCert,
            onCompleted: () => { refreshRatings(); goToCert(); }
          });
        } catch (err) {
          showToast(humanizeError(err), "error");
          okBtn.disabled = false;
          okBtn.textContent = "Ya, Simpan Presensi";
        }
      });
    });
  }

  async function refreshRatings() {
    if (!client) return;
    const { data } = await client.rpc("get_webinar_ratings");
    state.ratings = {};
    (data || []).forEach((r) => { state.ratings[r.webinar_id] = r; });
    renderWebinarGrid();
  }

  // Event Filter Tabs & Search Form
  document.querySelectorAll("[data-filter-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("[data-filter-tab]").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.activeFilter = tab.dataset.filterTab;
      renderWebinarGrid();
    });
  });

  document.getElementById("cert-search-form")?.addEventListener("submit", handleSearch);

  if (!isConfigured || !client) {
    document.getElementById("hero-dynamic").innerHTML = `
      <div class="glass-card rounded-3xl p-8 max-w-2xl mx-auto text-center space-y-3">
        <span class="status-pill bg-amber-100 text-amber-800">Konfigurasi Diperlukan</span>
        <h1 class="text-2xl font-extrabold text-[#1E1B2E]">Hubungkan Proyek Supabase Anda</h1>
        <p class="text-sm text-[#4B5563]">Jalankan <code>supabase/schema.sql</code> di SQL Editor Supabase, lalu isi <code>SUPABASE_URL</code> dan <code>SUPABASE_ANON_KEY</code> pada berkas <code>js/config.js</code>.</p>
      </div>`;
    return;
  }

  try {
    const [sRes, wRes, rRes, stRes, rkRes, uRes] = await Promise.all([
      client.from("app_settings").select("*").eq("id", 1).maybeSingle(),
      client.from("webinars").select("*").eq("is_archived", false).order("webinar_date", { ascending: false }),
      client.rpc("get_webinar_ratings"),
      client.from("master_employment_statuses").select("*").eq("is_active", true).order("sort_order", { ascending: true }),
      client.from("master_ranks").select("*").eq("is_active", true).order("sort_order", { ascending: true }),
      client.from("master_units").select("*").eq("is_active", true).order("sort_order", { ascending: true }).order("name", { ascending: true })
    ]);
    if (sRes.data) state.settings = sRes.data;
    state.webinars = wRes.data || [];
    (rRes.data || []).forEach((r) => { state.ratings[r.webinar_id] = r; });
    state.statuses = stRes.data || [];
    state.ranks = rkRes.data || [];
    state.units = uRes.data || [];
    state.heroWebinar = pickHeroWebinar(state.webinars);

    applySettings();
    renderHero();
    renderWebinarGrid();
  } catch (err) {
    showToast(humanizeError(err), "error");
  }
});
