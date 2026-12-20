/**
 * LOGIKA PANEL ADMINISTRATOR (admin.html)
 * Auth Supabase Email+Password, Dashboard, CRUD Webinar & Editor Sertifikat,
 * Data Peserta (server-side pagination >1.000 baris), Survei, Master Data, Settings.
 */
document.addEventListener("DOMContentLoaded", async () => {
  const {
    client, isConfigured, escapeHtml, safeUrl, formatWIB, formatDateID,
    toWIBDateTimeLocal, fromWIBDateTimeLocal, compressImageToWebP,
    showToast, humanizeError, getDefaultCertLayout, formatCertNumberPreview
  } = window.SupabaseApp;

  const state = {
    user: null,
    activeTab: "dashboard",
    webinars: [],
    settings: null,
    attFilterWebinar: "",
    attSearch: "",
    attPage: 1,
    attPageSize: "25", // "10"|"25"|"50"|"100"|"all"
    attTotal: 0,
    attRows: [],
    masterSubTab: "statuses",
    dashChart: null
  };

  const loginView = document.getElementById("admin-login-view");
  const appView = document.getElementById("admin-app-view");
  const mainArea = document.getElementById("admin-main-content");

  if (!isConfigured || !client) {
    loginView.innerHTML = `
      <div class="glass-card rounded-3xl p-8 max-w-md w-full text-center space-y-3">
        <span class="status-pill bg-amber-100 text-amber-800">Setup Supabase</span>
        <h1 class="text-xl font-extrabold text-[#1E1B2E]">Konfigurasi Belum Diisi</h1>
        <p class="text-sm text-[#4B5563]">Silakan jalankan <code>supabase/schema.sql</code> lalu lengkapi <code>SUPABASE_URL</code> dan <code>SUPABASE_ANON_KEY</code> di <code>js/config.js</code>.</p>
      </div>`;
    return;
  }

  // Eye toggle password
  const pwdInput = document.getElementById("login-password");
  const eyeBtn = document.getElementById("toggle-pwd-eye");
  eyeBtn?.addEventListener("click", () => {
    const show = pwdInput.type === "password";
    pwdInput.type = show ? "text" : "password";
    eyeBtn.setAttribute("aria-label", show ? "Sembunyikan password" : "Lihat password");
  });

  // Auth submit
  document.getElementById("admin-login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("login-submit-btn");
    const email = document.getElementById("login-email").value.trim();
    const password = pwdInput.value;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-sm"></span><span>Memverifikasi...</span>';
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      state.user = data.user;
      await enterApp();
    } catch (err) {
      showToast(humanizeError(err), "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Masuk Panel Admin";
    }
  });

  // Logout
  document.getElementById("admin-logout-btn")?.addEventListener("click", async () => {
    await client.auth.signOut();
    state.user = null;
    appView.classList.add("hidden");
    loginView.classList.remove("hidden");
    showToast("Anda telah keluar.", "info");
  });

  // Mobile Sidebar Drawer
  const sidebar = document.getElementById("admin-sidebar");
  const drawerOverlay = document.getElementById("sidebar-overlay");
  const toggleDrawer = (open) => {
    sidebar?.classList.toggle("-translate-x-full", !open);
    drawerOverlay?.classList.toggle("hidden", !open);
  };
  document.getElementById("mobile-menu-btn")?.addEventListener("click", () => toggleDrawer(true));
  drawerOverlay?.addEventListener("click", () => toggleDrawer(false));

  // Tab navigation
  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = btn.dataset.adminTab;
      document.querySelectorAll("[data-admin-tab]").forEach((b) => b.classList.toggle("active", b.dataset.adminTab === state.activeTab));
      toggleDrawer(false);
      renderCurrentTab();
    });
  });

  async function refreshWebinars() {
    const { data, error } = await client.from("webinars").select("*").order("webinar_date", { ascending: false }).order("id", { ascending: false });
    if (error) throw error;
    state.webinars = data || [];
  }

  async function enterApp() {
    loginView.classList.add("hidden");
    appView.classList.remove("hidden");
    document.getElementById("admin-user-email").textContent = state.user?.email || "Administrator";
    await refreshWebinars();
    const { data: sData } = await client.from("app_settings").select("*").eq("id", 1).maybeSingle();
    state.settings = sData || null;
    renderCurrentTab();
  }

  function renderCurrentTab() {
    if (state.dashChart) { try { state.dashChart.destroy(); } catch (_) {} state.dashChart = null; }
    switch (state.activeTab) {
      case "dashboard": return renderDashboard();
      case "webinars": return renderWebinarsTab();
      case "attendances": return renderAttendancesTab();
      case "surveys": return window.SurveyModule.renderAdminSurveySection(mainArea, state.webinars);
      case "master": return renderMasterTab();
      case "settings": return renderSettingsTab();
    }
  }

  // ------------------------------------------------------------------
  // 1. DASHBOARD & RINGKASAN
  // ------------------------------------------------------------------
  async function renderDashboard() {
    mainArea.innerHTML = `<div class="py-16 flex justify-center"><span class="spinner-indigo"></span></div>`;
    try {
      const { data, error } = await client.rpc("get_admin_dashboard_stats");
      if (error) throw error;
      const perW = Array.isArray(data.per_webinar) ? data.per_webinar : [];
      mainArea.innerHTML = `
        <div class="space-y-6">
          <div>
            <h2 class="text-xl font-extrabold text-[#1E1B2E]">Dashboard &amp; Ringkasan</h2>
            <p class="text-xs text-[#6B7280]">Pantau total webinar, presensi peserta, serta kepuasan penyelenggaraan secara langsung.</p>
          </div>
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-[#E9E6F7] p-4 shadow-sm">
              <div class="text-xs text-[#6B7280] font-medium">Webinar Aktif</div>
              <div class="text-2xl sm:text-3xl font-extrabold text-[#1E1B2E] mt-1">${data.active_webinars} <span class="text-xs font-medium text-[#6B7280]">/ ${data.total_webinars}</span></div>
            </div>
            <div class="bg-white rounded-2xl border border-[#E9E6F7] p-4 shadow-sm">
              <div class="text-xs text-[#6B7280] font-medium">Total Presensi</div>
              <div class="text-2xl sm:text-3xl font-extrabold text-[#6153CE] mt-1">${Number(data.total_attendances).toLocaleString("id-ID")}</div>
            </div>
            <div class="bg-white rounded-2xl border border-[#E9E6F7] p-4 shadow-sm">
              <div class="text-xs text-[#6B7280] font-medium">Respon Survei</div>
              <div class="text-2xl sm:text-3xl font-extrabold text-[#1E1B2E] mt-1">${Number(data.total_surveys).toLocaleString("id-ID")}</div>
            </div>
            <div class="bg-white rounded-2xl border border-[#E9E6F7] p-4 shadow-sm">
              <div class="text-xs text-[#6B7280] font-medium">Rata-rata Rating</div>
              <div class="text-2xl sm:text-3xl font-extrabold text-[#1E1B2E] mt-1">${Number(data.avg_rating || 0).toFixed(2)} <span class="text-[#F1BA29]">★</span></div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-[#E9E6F7] p-5 shadow-sm">
            <h3 class="text-sm font-bold text-[#1E1B2E] mb-3">Grafik Jumlah Peserta per Webinar</h3>
            ${perW.length ? `<div class="relative h-64"><canvas id="dash-bar-chart"></canvas></div>` : `<p class="text-xs text-[#6B7280] py-8 text-center">Belum ada data webinar.</p>`}
          </div>

          <div class="bg-white rounded-2xl border border-[#E9E6F7] p-5 shadow-sm">
            <h3 class="text-sm font-bold text-[#1E1B2E] mb-3">Status Webinar Terbaru</h3>
            <div class="table-scroll-wrap">
              <table class="data-table">
                <thead><tr><th>Webinar</th><th>Tanggal</th><th>Peserta</th><th>Survei</th><th>Sertifikat</th></tr></thead>
                <tbody>
                  ${perW.length ? perW.map((w) => `
                    <tr>
                      <td class="font-semibold text-[#1E1B2E]">${escapeHtml(w.title)}${w.is_archived ? ' <span class="status-pill bg-gray-100 text-gray-500 ml-1">Arsip</span>' : ""}</td>
                      <td class="whitespace-nowrap">${escapeHtml(formatDateID(w.webinar_date))}</td>
                      <td class="font-bold">${w.participant_count}</td>
                      <td>${w.survey_count} (${w.avg_rating ? w.avg_rating + " ★" : "-"})</td>
                      <td>${w.is_certificate_published ? `<span class="status-pill status-published">Dirilis</span>` : `<span class="status-pill status-pending">Ditahan</span>`}</td>
                    </tr>
                  `).join("") : `<tr><td colspan="5" class="text-center text-[#6B7280] py-6">Belum ada webinar terdaftar.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      if (perW.length && window.Chart) {
        const ctx = document.getElementById("dash-bar-chart").getContext("2d");
        const ordered = [...perW].reverse();
        state.dashChart = new window.Chart(ctx, {
          type: "bar",
          data: {
            labels: ordered.map((w) => w.title.length > 26 ? w.title.slice(0, 26) + "…" : w.title),
            datasets: [{ label: "Peserta", data: ordered.map((w) => w.participant_count), backgroundColor: "#6153CE", borderRadius: 8 }]
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
        });
      }
    } catch (err) {
      mainArea.innerHTML = `<div class="p-4 bg-rose-50 text-rose-700 rounded-2xl text-sm">${escapeHtml(humanizeError(err))}</div>`;
    }
  }

  // ------------------------------------------------------------------
  // 2. KELOLA WEBINAR & EDITOR SERTIFIKAT
  // ------------------------------------------------------------------
  async function renderWebinarsTab() {
    await refreshWebinars();
    mainArea.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-extrabold text-[#1E1B2E]">Kelola Webinar &amp; Editor Sertifikat</h2>
            <p class="text-xs text-[#6B7280]">Atur jadwal, jendela absensi WIB, saklar rilis sertifikat, penomoran otomatis, dan tata letak PDF.</p>
          </div>
          <button type="button" id="btn-add-webinar" class="btn-pill-primary px-5 py-2.5 text-xs">+ Tambah Webinar</button>
        </div>

        <div class="table-scroll-wrap shadow-sm">
          <table class="data-table">
            <thead>
              <tr>
                <th>Webinar &amp; Tanggal</th>
                <th>Override Absensi</th>
                <th>Rilis Sertifikat</th>
                <th>Nomor Terakhir</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${state.webinars.length ? state.webinars.map((w) => `
                <tr>
                  <td>
                    <div class="font-bold text-[#1E1B2E]">${escapeHtml(w.title)}</div>
                    <div class="text-xs text-[#6B7280]">${escapeHtml(formatDateID(w.webinar_date))}</div>
                  </td>
                  <td>
                    <select data-override-id="${w.id}" class="form-input !w-auto !py-1 !text-xs">
                      <option value="auto" ${w.attendance_override === "auto" ? "selected" : ""}>Otomatis</option>
                      <option value="open" ${w.attendance_override === "open" ? "selected" : ""}>Buka Paksa</option>
                      <option value="closed" ${w.attendance_override === "closed" ? "selected" : ""}>Tutup Paksa</option>
                    </select>
                  </td>
                  <td>
                    <label class="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold">
                      <input type="checkbox" data-pub-toggle="${w.id}" ${w.is_certificate_published ? "checked" : ""} class="w-4 h-4 accent-[#6153CE]" />
                      <span class="${w.is_certificate_published ? "text-[#4F42B8]" : "text-amber-700"}">${w.is_certificate_published ? "Dirilis" : "Ditahan"}</span>
                    </label>
                  </td>
                  <td class="text-xs font-mono">${escapeHtml(formatCertNumberPreview(w.cert_number_template, Math.max(w.cert_last_number, 0) || w.cert_start_number, w.cert_digits, w.webinar_date))} <span class="text-[#6B7280]">(ke-${w.cert_last_number})</span></td>
                  <td>${w.is_archived ? `<span class="status-pill bg-gray-200 text-gray-600">Diarsipkan</span>` : `<span class="status-pill status-open">Aktif</span>`}</td>
                  <td>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <button type="button" data-cert-editor="${w.id}" class="px-3 py-1.5 rounded-full text-xs font-bold bg-[#EEECFC] text-[#4F42B8] hover:bg-[#DDD8F9]">Editor Sertifikat</button>
                      <button type="button" data-edit-webinar="${w.id}" class="btn-pill-soft px-3 py-1.5 text-xs">Edit</button>
                      <button type="button" data-archive-webinar="${w.id}" data-cur="${w.is_archived}" class="btn-pill-soft px-3 py-1.5 text-xs">${w.is_archived ? "Pulihkan" : "Arsipkan"}</button>
                      <button type="button" data-del-webinar="${w.id}" class="px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-600 hover:bg-rose-100">Hapus</button>
                    </div>
                  </td>
                </tr>
              `).join("") : `<tr><td colspan="6" class="text-center text-[#6B7280] py-8">Belum ada webinar. Klik "+ Tambah Webinar" untuk memulai.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    mainArea.querySelector("#btn-add-webinar").addEventListener("click", () => openWebinarModal(null));

    mainArea.querySelectorAll("[data-override-id]").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const { error } = await client.from("webinars").update({ attendance_override: sel.value, updated_by: state.user.email }).eq("id", Number(sel.dataset.overrideId));
        if (error) showToast(humanizeError(error), "error");
        else showToast("Mode override absensi diperbarui.", "success");
      });
    });

    mainArea.querySelectorAll("[data-pub-toggle]").forEach((chk) => {
      chk.addEventListener("change", async () => {
        const { error } = await client.from("webinars").update({ is_certificate_published: chk.checked, updated_by: state.user.email }).eq("id", Number(chk.dataset.pubToggle));
        if (error) { showToast(humanizeError(error), "error"); chk.checked = !chk.checked; return; }
        showToast(chk.checked ? "Sertifikat dirilis ke publik." : "Sertifikat ditahan untuk verifikasi.", "success");
        renderWebinarsTab();
      });
    });

    mainArea.querySelectorAll("[data-cert-editor]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = state.webinars.find((x) => String(x.id) === btn.dataset.certEditor);
        if (w) window.CertEditor.openCertEditor(w, state.webinars, renderWebinarsTab);
      });
    });

    mainArea.querySelectorAll("[data-edit-webinar]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = state.webinars.find((x) => String(x.id) === btn.dataset.editWebinar);
        if (w) openWebinarModal(w);
      });
    });

    mainArea.querySelectorAll("[data-archive-webinar]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const next = btn.dataset.cur !== "true";
        const { error } = await client.from("webinars").update({ is_archived: next, updated_by: state.user.email }).eq("id", Number(btn.dataset.archiveWebinar));
        if (error) showToast(humanizeError(error), "error");
        else { showToast(next ? "Webinar diarsipkan." : "Webinar dipulihkan.", "success"); renderWebinarsTab(); }
      });
    });

    // Hapus permanen wajib konfirmasi ganda mengetik ulang nama webinar
    mainArea.querySelectorAll("[data-del-webinar]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = state.webinars.find((x) => String(x.id) === btn.dataset.delWebinar);
        if (!w) return;
        const m = document.createElement("div");
        m.className = "modal-backdrop";
        m.innerHTML = `
          <div class="modal-panel max-w-md p-6 space-y-4">
            <h4 class="text-base font-bold text-rose-700">Konfirmasi Hapus Permanen</h4>
            <p class="text-xs text-[#4B5563]">Menghapus webinar akan menghapus seluruh data peserta dan respon survei terkait. Disarankan untuk <strong>mengarsipkan</strong> saja. Jika yakin, ketik ulang nama webinar berikut persis sama:</p>
            <div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">${escapeHtml(w.title)}</div>
            <input id="del-confirm-input" type="text" placeholder="Ketik ulang nama webinar..." class="form-input !text-xs" />
            <div class="flex justify-end gap-2">
              <button type="button" data-close class="btn-pill-soft px-4 py-2 text-xs">Batal</button>
              <button type="button" id="del-confirm-btn" disabled class="px-4 py-2 rounded-full text-xs font-bold bg-rose-600 text-white disabled:opacity-40">Hapus Permanen</button>
            </div>
          </div>`;
        document.body.appendChild(m);
        m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => m.remove()));
        const inp = m.querySelector("#del-confirm-input");
        const ok = m.querySelector("#del-confirm-btn");
        inp.addEventListener("input", () => { ok.disabled = inp.value.trim() !== w.title.trim(); });
        ok.addEventListener("click", async () => {
          const { error } = await client.from("webinars").delete().eq("id", w.id);
          if (error) showToast(humanizeError(error), "error");
          else { showToast("Webinar dihapus permanen.", "success"); m.remove(); renderWebinarsTab(); }
        });
      });
    });
  }

  function openWebinarModal(existing = null) {
    const m = document.createElement("div");
    m.className = "modal-backdrop";
    m.innerHTML = `
      <div class="modal-panel max-w-3xl !max-h-[94vh]">
        <div class="flex items-center justify-between px-5 py-4 border-b border-[#E9E6F7]">
          <h3 class="text-lg font-bold text-[#1E1B2E]">${existing ? "Edit Webinar" : "Tambah Webinar Baru"}</h3>
          <button type="button" data-close class="w-9 h-9 rounded-full bg-[#F7F6FC] font-bold text-lg">×</button>
        </div>
        <form id="wb-form" class="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label class="block sm:col-span-2"><span class="font-bold text-[#374151]">Judul Webinar <span class="text-rose-500">*</span></span>
              <input id="wf-title" required value="${escapeHtml(existing?.title || "")}" class="form-input mt-1 !text-sm" /></label>
            <label class="block"><span class="font-bold text-[#374151]">Tanggal Webinar <span class="text-rose-500">*</span></span>
              <input id="wf-date" type="date" required value="${escapeHtml(existing?.webinar_date || "")}" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold text-[#374151]">Cover Webinar (otomatis kompres WebP)</span>
              <input id="wf-cover-file" type="file" accept="image/*" class="block w-full mt-1 text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-full file:border-0 file:bg-[#EEECFC] file:text-[#6153CE] file:font-semibold" /></label>
            <label class="block sm:col-span-2"><span class="font-bold text-[#374151]">URL Cover Webinar</span>
              <input id="wf-cover-url" type="url" value="${escapeHtml(existing?.cover_url || "")}" placeholder="Otomatis terisi saat upload atau tempel URL publik" class="form-input mt-1" /></label>
            <label class="block sm:col-span-2"><span class="font-bold text-[#374151]">Deskripsi Singkat</span>
              <textarea id="wf-desc" rows="2" class="form-input mt-1">${escapeHtml(existing?.short_description || "")}</textarea></label>
            <label class="block"><span class="font-bold text-[#374151]">Link Zoom</span>
              <input id="wf-zoom" type="url" value="${escapeHtml(existing?.zoom_url || "")}" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold text-[#374151]">Link YouTube</span>
              <input id="wf-yt" type="url" value="${escapeHtml(existing?.youtube_url || "")}" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold text-[#374151]">Link Materi</span>
              <input id="wf-mat" type="url" value="${escapeHtml(existing?.material_url || "")}" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold text-[#374151]">Link QnA</span>
              <input id="wf-qna" type="url" value="${escapeHtml(existing?.qna_url || "")}" class="form-input mt-1" /></label>
            <label class="block sm:col-span-2"><span class="font-bold text-[#374151]">Link Virtual Background (Opsional)</span>
              <input id="wf-vbg" type="url" value="${escapeHtml(existing?.vbg_url || "")}" class="form-input mt-1" /></label>

            <div class="sm:col-span-2 border-t border-[#ECEAF5] pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label class="block"><span class="font-bold text-[#374151]">Mulai Absensi (WIB)</span>
                <input id="wf-start" type="datetime-local" value="${toWIBDateTimeLocal(existing?.attendance_start)}" class="form-input mt-1" /></label>
              <label class="block"><span class="font-bold text-[#374151]">Selesai Absensi (WIB)</span>
                <input id="wf-end" type="datetime-local" value="${toWIBDateTimeLocal(existing?.attendance_end)}" class="form-input mt-1" /></label>
              <label class="block"><span class="font-bold text-[#374151]">Mode Override Manual</span>
                <select id="wf-override" class="form-input mt-1">
                  <option value="auto" ${!existing || existing.attendance_override === "auto" ? "selected" : ""}>Otomatis (Jadwal)</option>
                  <option value="open" ${existing?.attendance_override === "open" ? "selected" : ""}>Buka Paksa</option>
                  <option value="closed" ${existing?.attendance_override === "closed" ? "selected" : ""}>Tutup Paksa</option>
                </select></label>
            </div>

            <div class="sm:col-span-2 border-t border-[#ECEAF5] pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label class="block sm:col-span-2"><span class="font-bold text-[#374151]">Template Nomor Sertifikat</span>
                <input id="wf-tpl" value="${escapeHtml(existing?.cert_number_template || "{{NO}}/WEB/{{BULAN_ROMAWI}}/{{TAHUN}}")}" class="form-input mt-1 font-mono" /></label>
              <label class="block"><span class="font-bold text-[#374151]">Mulai No. Urut</span>
                <input id="wf-startno" type="number" min="1" value="${existing?.cert_start_number || 1}" class="form-input mt-1" /></label>
              <label class="block"><span class="font-bold text-[#374151]">Jumlah Digit (cth 3 → 001)</span>
                <input id="wf-digits" type="number" min="1" max="8" value="${existing?.cert_digits || 3}" class="form-input mt-1" /></label>
              <label class="flex items-center gap-2 pt-5 cursor-pointer">
                <input id="wf-qr" type="checkbox" ${existing ? (existing.enable_qr ? "checked" : "") : "checked"} class="w-4 h-4 accent-[#6153CE]" />
                <span class="font-bold text-[#374151]">Aktifkan QR Verifikasi</span>
              </label>
              <label class="flex items-center gap-2 pt-5 cursor-pointer">
                <input id="wf-pub" type="checkbox" ${existing?.is_certificate_published ? "checked" : ""} class="w-4 h-4 accent-[#6153CE]" />
                <span class="font-bold text-[#374151]">Rilis Sertifikat Publik</span>
              </label>
            </div>
          </div>
          <p class="text-[11px] text-[#6B7280]">Variabel nomor sertifikat: <code>{{NO}}</code>, <code>{{BULAN}}</code>, <code>{{BULAN_ROMAWI}}</code>, <code>{{TAHUN}}</code>.</p>
        </form>
        <div class="flex justify-end gap-2 px-5 py-4 border-t border-[#E9E6F7] bg-[#FAF9FE]">
          <button type="button" data-close class="btn-pill-soft px-4 py-2 text-xs">Batal</button>
          <button type="submit" form="wb-form" id="wf-save-btn" class="btn-pill-primary px-6 py-2 text-xs">Simpan Webinar</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => m.remove()));

    m.querySelector("#wf-cover-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      showToast("Mengompresi & mengunggah cover WebP...", "info", 2500);
      try {
        const { blob } = await compressImageToWebP(file, 1080, 0.82);
        const path = `cover_${Date.now()}.webp`;
        const { error } = await client.storage.from("webinar-covers").upload(path, blob, { contentType: "image/webp", upsert: true });
        if (error) throw error;
        const { data: pub } = client.storage.from("webinar-covers").getPublicUrl(path);
        m.querySelector("#wf-cover-url").value = pub.publicUrl;
        showToast("Cover berhasil diunggah!", "success");
      } catch (err) {
        showToast(humanizeError(err), "error");
      }
    });

    m.querySelector("#wb-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const saveBtn = m.querySelector("#wf-save-btn");
      saveBtn.disabled = true;
      const payload = {
        title: m.querySelector("#wf-title").value.trim(),
        webinar_date: m.querySelector("#wf-date").value,
        cover_url: m.querySelector("#wf-cover-url").value.trim() || null,
        short_description: m.querySelector("#wf-desc").value.trim() || null,
        zoom_url: m.querySelector("#wf-zoom").value.trim() || null,
        youtube_url: m.querySelector("#wf-yt").value.trim() || null,
        material_url: m.querySelector("#wf-mat").value.trim() || null,
        qna_url: m.querySelector("#wf-qna").value.trim() || null,
        vbg_url: m.querySelector("#wf-vbg").value.trim() || null,
        attendance_start: fromWIBDateTimeLocal(m.querySelector("#wf-start").value),
        attendance_end: fromWIBDateTimeLocal(m.querySelector("#wf-end").value),
        attendance_override: m.querySelector("#wf-override").value,
        cert_number_template: m.querySelector("#wf-tpl").value.trim() || "{{NO}}/WEB/{{BULAN_ROMAWI}}/{{TAHUN}}",
        cert_start_number: Math.max(1, Number(m.querySelector("#wf-startno").value) || 1),
        cert_digits: Math.max(1, Math.min(8, Number(m.querySelector("#wf-digits").value) || 3)),
        enable_qr: m.querySelector("#wf-qr").checked,
        is_certificate_published: m.querySelector("#wf-pub").checked,
        updated_by: state.user.email
      };
      if (!existing) {
        payload.created_by = state.user.email;
        payload.cert_layout = getDefaultCertLayout();
      }
      const op = existing
        ? client.from("webinars").update(payload).eq("id", existing.id)
        : client.from("webinars").insert(payload);
      const { error } = await op;
      if (error) { showToast(humanizeError(error), "error"); saveBtn.disabled = false; return; }
      showToast(existing ? "Webinar diperbarui." : "Webinar baru ditambahkan.", "success");
      m.remove();
      renderWebinarsTab();
    });
  }

  // ------------------------------------------------------------------
  // 3. DATA PESERTA & IMPORT/EXPORT (Server-Side Pagination >1.000 baris)
  // ------------------------------------------------------------------
  async function fetchAttendancesPage() {
    const buildQuery = (countOnly = false) => {
      let q = client.from("attendances").select(
        countOnly ? "id" : "*, webinars(id, title, webinar_date, cert_bg_url, cert_layout, enable_qr)",
        countOnly ? { count: "exact", head: true } : { count: "exact" }
      );
      if (state.attFilterWebinar) q = q.eq("webinar_id", Number(state.attFilterWebinar));
      if (state.attSearch.trim()) {
        const s = state.attSearch.trim().replace(/[,%()]/g, "");
        q = q.or(`full_name.ilike.%${s}%,nip.ilike.%${s}%,email.ilike.%${s}%,work_unit.ilike.%${s}%,certificate_number.ilike.%${s}%`);
      }
      return q.order("submitted_at", { ascending: false });
    };

    if (state.attPageSize === "all") {
      let all = [];
      let from = 0;
      const step = 1000;
      let total = 0;
      while (true) {
        const { data, count, error } = await buildQuery(false).range(from, from + step - 1);
        if (error) throw error;
        total = count ?? total;
        if (!data || data.length === 0) break;
        all = all.concat(data);
        if (data.length < step) break;
        from += step;
      }
      state.attRows = all;
      state.attTotal = total || all.length;
    } else {
      const size = Number(state.attPageSize);
      const from = (state.attPage - 1) * size;
      const { data, count, error } = await buildQuery(false).range(from, from + size - 1);
      if (error) throw error;
      state.attRows = data || [];
      state.attTotal = count ?? 0;
    }
  }

  async function renderAttendancesTab() {
    mainArea.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-extrabold text-[#1E1B2E]">Data Peserta &amp; Import/Export</h2>
            <p class="text-xs text-[#6B7280]">Server-side pagination (mendukung ribuan baris), import Excel bebas duplikat, undo batch, dan unduh sertifikat langsung.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="att-btn-add" class="btn-pill-soft px-3.5 py-2 text-xs">+ Tambah Manual</button>
            <button type="button" id="att-btn-import" class="btn-pill-primary px-4 py-2 text-xs">Import Excel / Undo</button>
            <button type="button" id="att-btn-expxlsx" class="btn-pill-soft px-3.5 py-2 text-xs">Export .xlsx</button>
            <button type="button" id="att-btn-expcsv" class="btn-pill-soft px-3.5 py-2 text-xs">Export .csv</button>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-[#E9E6F7] p-4 flex flex-wrap items-center gap-3">
          <select id="att-filter-webinar" class="form-input !w-auto min-w-[200px] !py-2 !text-xs">
            <option value="">Semua Webinar</option>
            ${state.webinars.map((w) => `<option value="${w.id}" ${String(w.id) === String(state.attFilterWebinar) ? "selected" : ""}>${escapeHtml(w.title)}</option>`).join("")}
          </select>
          <input id="att-search-input" type="search" value="${escapeHtml(state.attSearch)}" placeholder="Cari nama, NIP, email, unit kerja, no. sertifikat..." class="form-input !w-auto flex-1 min-w-[200px] !py-2 !text-xs" />
          <button type="button" id="att-search-btn" class="btn-pill-soft px-4 py-2 text-xs">Cari</button>
          <div class="flex items-center gap-1.5 text-xs ml-auto">
            <span class="text-[#6B7280]">Tampilkan:</span>
            <select id="att-pagesize" class="form-input !w-auto !py-1.5 !text-xs font-semibold">
              ${["10", "25", "50", "100", "all"].map((sz) => `<option value="${sz}" ${state.attPageSize === sz ? "selected" : ""}>${sz === "all" ? "Semua" : sz}</option>`).join("")}
            </select>
          </div>
        </div>

        <div id="att-table-area" class="bg-white rounded-2xl border border-[#E9E6F7] p-2"></div>
        <div id="att-pagination-bar" class="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]"></div>
      </div>
    `;

    const reload = async () => {
      const area = mainArea.querySelector("#att-table-area");
      const pBar = mainArea.querySelector("#att-pagination-bar");
      area.innerHTML = `<div class="py-12 flex justify-center"><span class="spinner-indigo"></span></div>`;
      try {
        await fetchAttendancesPage();
        area.innerHTML = `
          <div class="table-scroll-wrap !border-0">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Timestamp (WIB)</th>
                  <th>Nama &amp; Status</th>
                  <th>NIP / Email</th>
                  <th>Unit Kerja / Jabatan</th>
                  <th>Webinar</th>
                  <th>No. Sertifikat</th>
                  <th>Sumber</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${state.attRows.length ? state.attRows.map((r, idx) => `
                  <tr>
                    <td class="whitespace-nowrap text-xs">${escapeHtml(formatWIB(r.submitted_at))}</td>
                    <td>
                      <div class="font-bold text-[#1E1B2E]">${escapeHtml(r.full_name)}</div>
                      <div class="text-[11px] text-[#6B7280]">${escapeHtml(r.employment_status || "-")} ${r.rank_grade ? `· ${escapeHtml(r.rank_grade)}` : ""}</div>
                    </td>
                    <td class="text-xs">
                      <div class="font-mono">${escapeHtml(r.nip || "-")}</div>
                      <div class="text-[#6B7280]">${escapeHtml(r.email || "-")}</div>
                    </td>
                    <td class="text-xs">
                      <div>${escapeHtml(r.work_unit || "-")}</div>
                      <div class="text-[#6B7280]">${escapeHtml(r.position || "")}</div>
                    </td>
                    <td class="text-xs max-w-[180px] truncate" title="${escapeHtml(r.webinars?.title || "")}">${escapeHtml(r.webinars?.title || "-")}</td>
                    <td class="text-xs font-mono whitespace-nowrap">${escapeHtml(r.certificate_number || "-")}</td>
                    <td><span class="status-pill ${r.source === "import" ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700"}">${r.source}</span></td>
                    <td>
                      <div class="flex items-center gap-1.5 whitespace-nowrap">
                        <button type="button" data-att-pdf="${idx}" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EEECFC] text-[#4F42B8]">PDF</button>
                        <button type="button" data-att-del="${r.id}" class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-600">Hapus</button>
                      </div>
                    </td>
                  </tr>
                `).join("") : `<tr><td colspan="8" class="text-center text-[#6B7280] py-8">Belum ada data peserta yang cocok.</td></tr>`}
              </tbody>
            </table>
          </div>`;

        area.querySelectorAll("[data-att-pdf]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const r = state.attRows[Number(btn.dataset.attPdf)];
            const w = r.webinars || {};
            window.CertPDF.openCertificatePreviewModal({
              bgUrl: w.cert_bg_url,
              layout: w.cert_layout,
              record: r,
              enableQr: Boolean(w.enable_qr),
              webinarTitle: w.title || "Webinar"
            });
          });
        });

        area.querySelectorAll("[data-att-del]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            if (!confirm("Hapus baris presensi ini?")) return;
            const { error } = await client.from("attendances").delete().eq("id", Number(btn.dataset.attDel));
            if (error) showToast(humanizeError(error), "error");
            else { showToast("Baris dihapus.", "success"); reload(); }
          });
        });

        const totalPages = state.attPageSize === "all" ? 1 : Math.max(1, Math.ceil(state.attTotal / Number(state.attPageSize)));
        pBar.innerHTML = `
          <span>Menampilkan <strong>${state.attRows.length}</strong> dari <strong>${state.attTotal.toLocaleString("id-ID")}</strong> total baris.</span>
          ${state.attPageSize !== "all" ? `
            <div class="flex items-center gap-2">
              <button type="button" id="att-prev" ${state.attPage <= 1 ? "disabled" : ""} class="btn-pill-soft px-3.5 py-1.5 text-xs disabled:opacity-40">← Sebel.</button>
              <span class="font-bold text-[#1E1B2E]">Hal. ${state.attPage} / ${totalPages}</span>
              <button type="button" id="att-next" ${state.attPage >= totalPages ? "disabled" : ""} class="btn-pill-soft px-3.5 py-1.5 text-xs disabled:opacity-40">Berikut →</button>
            </div>
          ` : ""}
        `;
        pBar.querySelector("#att-prev")?.addEventListener("click", () => { state.attPage = Math.max(1, state.attPage - 1); reload(); });
        pBar.querySelector("#att-next")?.addEventListener("click", () => { state.attPage = Math.min(totalPages, state.attPage + 1); reload(); });
      } catch (err) {
        area.innerHTML = `<p class="p-4 text-xs text-rose-600">${escapeHtml(humanizeError(err))}</p>`;
      }
    };

    mainArea.querySelector("#att-filter-webinar").addEventListener("change", (e) => { state.attFilterWebinar = e.target.value; state.attPage = 1; reload(); });
    mainArea.querySelector("#att-pagesize").addEventListener("change", (e) => { state.attPageSize = e.target.value; state.attPage = 1; reload(); });
    mainArea.querySelector("#att-search-btn").addEventListener("click", () => { state.attSearch = mainArea.querySelector("#att-search-input").value; state.attPage = 1; reload(); });
    mainArea.querySelector("#att-search-input").addEventListener("keydown", (e) => { if (e.key === "Enter") { state.attSearch = e.target.value; state.attPage = 1; reload(); } });
    mainArea.querySelector("#att-btn-import").addEventListener("click", () => {
      if (!state.webinars.length) { showToast("Tambahkan minimal 1 webinar terlebih dahulu.", "warning"); return; }
      window.ExcelHandler.openImportModal(state.webinars, state.attFilterWebinar, reload);
    });
    mainArea.querySelector("#att-btn-add").addEventListener("click", () => openManualAttendanceModal(reload));

    const doExport = async (fmt) => {
      showToast("Menyiapkan seluruh data untuk diunduh...", "info", 2000);
      const savedSize = state.attPageSize;
      state.attPageSize = "all";
      await fetchAttendancesPage();
      const wObj = state.webinars.find((w) => String(w.id) === String(state.attFilterWebinar));
      window.ExcelHandler.exportAttendances(state.attRows, wObj ? wObj.title : "Semua_Webinar", fmt);
      state.attPageSize = savedSize;
      reload();
    };
    mainArea.querySelector("#att-btn-expxlsx").addEventListener("click", () => doExport("xlsx"));
    mainArea.querySelector("#att-btn-expcsv").addEventListener("click", () => doExport("csv"));

    await reload();
  }

  function openManualAttendanceModal(onSaved) {
    if (!state.webinars.length) { showToast("Buat webinar terlebih dahulu.", "warning"); return; }
    const m = document.createElement("div");
    m.className = "modal-backdrop";
    m.innerHTML = `
      <div class="modal-panel max-w-lg">
        <div class="flex items-center justify-between px-5 py-4 border-b border-[#E9E6F7]">
          <h4 class="font-bold text-[#1E1B2E]">Tambah Peserta Manual</h4>
          <button type="button" data-close class="w-8 h-8 rounded-full bg-[#F7F6FC] font-bold">×</button>
        </div>
        <form id="ma-form" class="p-5 space-y-3 text-xs">
          <label class="block"><span class="font-bold">Webinar</span>
            <select id="ma-webinar" class="form-input mt-1">${state.webinars.map((w) => `<option value="${w.id}">${escapeHtml(w.title)}</option>`).join("")}</select></label>
          <label class="block"><span class="font-bold">Nama Lengkap *</span><input id="ma-name" required class="form-input mt-1" /></label>
          <div class="grid grid-cols-2 gap-3">
            <label class="block"><span class="font-bold">Status Kepegawaian</span><input id="ma-status" value="PNS" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold">NIP</span><input id="ma-nip" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold">Pangkat/Golongan</span><input id="ma-rank" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold">Jabatan</span><input id="ma-pos" class="form-input mt-1" /></label>
          </div>
          <label class="block"><span class="font-bold">Unit Kerja</span><input id="ma-unit" class="form-input mt-1" /></label>
          <div class="grid grid-cols-2 gap-3">
            <label class="block"><span class="font-bold">Email</span><input id="ma-email" type="email" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold">No. WhatsApp</span><input id="ma-wa" class="form-input mt-1" /></label>
          </div>
          <label class="block"><span class="font-bold">Nomor Sertifikat (kosong = otomatis)</span><input id="ma-certno" class="form-input mt-1" /></label>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" data-close class="btn-pill-soft px-4 py-2 text-xs">Batal</button>
            <button type="submit" class="btn-pill-primary px-5 py-2 text-xs">Simpan</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(m);
    m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => m.remove()));
    m.querySelector("#ma-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const row = {
        full_name: m.querySelector("#ma-name").value.trim(),
        employment_status: m.querySelector("#ma-status").value.trim(),
        nip: m.querySelector("#ma-nip").value.trim(),
        rank_grade: m.querySelector("#ma-rank").value.trim(),
        position: m.querySelector("#ma-pos").value.trim(),
        work_unit: m.querySelector("#ma-unit").value.trim(),
        email: m.querySelector("#ma-email").value.trim(),
        whatsapp: m.querySelector("#ma-wa").value.trim(),
        certificate_number: m.querySelector("#ma-certno").value.trim()
      };
      const { data, error } = await client.rpc("bulk_import_attendances", {
        p_webinar_id: Number(m.querySelector("#ma-webinar").value),
        p_batch_id: null,
        p_rows: [row]
      });
      if (error || (data && !data.success)) { showToast(humanizeError(error || data.error), "error"); return; }
      showToast("Peserta ditambahkan!", "success");
      m.remove();
      if (typeof onSaved === "function") onSaved();
    });
  }

  // ------------------------------------------------------------------
  // 4. MASTER DATA (CRUD + Soft Delete + Bulk Import CSV/Excel)
  // ------------------------------------------------------------------
  async function renderMasterTab() {
    const tables = {
      statuses: { table: "master_employment_statuses", label: "Status Kepegawaian" },
      ranks: { table: "master_ranks", label: "Pangkat / Golongan" },
      units: { table: "master_units", label: "Unit Kerja / Instansi" }
    };
    const meta = tables[state.masterSubTab];
    const { data, error } = await client.from(meta.table).select("*").order("sort_order", { ascending: true }).order("name", { ascending: true });
    if (error) { mainArea.innerHTML = `<p class="text-rose-600 text-sm">${escapeHtml(humanizeError(error))}</p>`; return; }

    mainArea.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-extrabold text-[#1E1B2E]">Master Data</h2>
            <p class="text-xs text-[#6B7280]">Menggunakan soft delete (<code>is_active</code>) agar aman terhadap data peserta lama.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <label class="btn-pill-soft px-3.5 py-2 text-xs cursor-pointer">
              Import CSV/Excel
              <input id="master-bulk-file" type="file" accept=".xlsx,.xls,.csv" class="hidden" />
            </label>
            <button type="button" id="master-add-btn" class="btn-pill-primary px-4 py-2 text-xs">+ Tambah ${escapeHtml(meta.label)}</button>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          ${Object.entries(tables).map(([k, v]) => `<button type="button" data-mtab="${k}" class="filter-tab ${state.masterSubTab === k ? "active" : ""}">${v.label}</button>`).join("")}
        </div>

        <div class="table-scroll-wrap shadow-sm">
          <table class="data-table">
            <thead>
              <tr>
                <th>Urutan</th>
                <th>Nama</th>
                ${state.masterSubTab === "statuses" ? "<th>Aturan Wajib Form Publik</th>" : ""}
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${(data || []).length ? data.map((row) => `
                <tr>
                  <td>${row.sort_order}</td>
                  <td class="font-semibold text-[#1E1B2E]">${escapeHtml(row.name)}</td>
                  ${state.masterSubTab === "statuses" ? `
                    <td class="text-xs space-x-1">
                      ${row.wajib_nip ? '<span class="status-pill status-published">Wajib NIP</span>' : ""}
                      ${row.wajib_pangkat ? '<span class="status-pill status-published">Wajib Pangkat</span>' : ""}
                      ${row.wajib_jabatan_unit ? '<span class="status-pill status-published">Wajib Jabatan/Unit</span>' : ""}
                      ${!row.wajib_nip && !row.wajib_pangkat && !row.wajib_jabatan_unit ? '<span class="text-[#6B7280]">Fleksibel (Non-ASN)</span>' : ""}
                    </td>
                  ` : ""}
                  <td>${row.is_active ? `<span class="status-pill status-open">Aktif</span>` : `<span class="status-pill bg-gray-100 text-gray-500">Nonaktif</span>`}</td>
                  <td>
                    <div class="flex items-center gap-1.5">
                      <button type="button" data-medit="${row.id}" class="btn-pill-soft px-3 py-1 text-xs">Edit</button>
                      <button type="button" data-mtoggle="${row.id}" data-cur="${row.is_active}" class="btn-pill-soft px-3 py-1 text-xs">${row.is_active ? "Nonaktifkan" : "Aktifkan"}</button>
                    </div>
                  </td>
                </tr>
              `).join("") : `<tr><td colspan="5" class="text-center text-[#6B7280] py-8">Belum ada data master.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    mainArea.querySelectorAll("[data-mtab]").forEach((b) => {
      b.addEventListener("click", () => { state.masterSubTab = b.dataset.mtab; renderMasterTab(); });
    });
    mainArea.querySelector("#master-add-btn").addEventListener("click", () => openMasterModal(meta, null));
    mainArea.querySelectorAll("[data-medit]").forEach((b) => {
      b.addEventListener("click", () => openMasterModal(meta, data.find((x) => String(x.id) === b.dataset.medit)));
    });
    mainArea.querySelectorAll("[data-mtoggle]").forEach((b) => {
      b.addEventListener("click", async () => {
        const next = b.dataset.cur !== "true";
        const { error: uErr } = await client.from(meta.table).update({ is_active: next }).eq("id", Number(b.dataset.mtoggle));
        if (uErr) showToast(humanizeError(uErr), "error");
        else renderMasterTab();
      });
    });

    // Import massal Excel/CSV untuk master (ambil kolom pertama sebagai nama)
    mainArea.querySelector("#master-bulk-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = await window.ExcelHandler.parseSpreadsheetFile(file);
        const names = parsed.rows.map((r) => String(r[0] || "").trim()).filter(Boolean);
        if (!names.length) { showToast("Tidak ada nilai pada kolom pertama file.", "warning"); return; }
        const inserts = names.map((nm, idx) => ({ name: nm, sort_order: idx + 1, is_active: true }));
        const { error: iErr } = await client.from(meta.table).insert(inserts);
        if (iErr) throw iErr;
        showToast(`${inserts.length} data ${meta.label} berhasil diimpor.`, "success");
        renderMasterTab();
      } catch (err) {
        showToast(humanizeError(err), "error");
      }
    });
  }

  function openMasterModal(meta, existing) {
    const isStatus = state.masterSubTab === "statuses";
    const m = document.createElement("div");
    m.className = "modal-backdrop";
    m.innerHTML = `
      <div class="modal-panel max-w-md">
        <div class="flex items-center justify-between px-5 py-4 border-b border-[#E9E6F7]">
          <h4 class="font-bold text-[#1E1B2E]">${existing ? "Edit" : "Tambah"} ${escapeHtml(meta.label)}</h4>
          <button type="button" data-close class="w-8 h-8 rounded-full bg-[#F7F6FC] font-bold">×</button>
        </div>
        <form id="mm-form" class="p-5 space-y-3 text-xs">
          <label class="block"><span class="font-bold">Nama *</span><input id="mm-name" required value="${escapeHtml(existing?.name || "")}" class="form-input mt-1" /></label>
          <label class="block"><span class="font-bold">Urutan Tampil</span><input id="mm-order" type="number" value="${existing?.sort_order ?? 1}" class="form-input mt-1" /></label>
          ${isStatus ? `
            <div class="space-y-2 pt-1">
              <label class="flex items-center gap-2 cursor-pointer"><input id="mm-nip" type="checkbox" ${existing?.wajib_nip ? "checked" : ""} class="accent-[#6153CE]" /><span>Wajib NIP</span></label>
              <label class="flex items-center gap-2 cursor-pointer"><input id="mm-rank" type="checkbox" ${existing?.wajib_pangkat ? "checked" : ""} class="accent-[#6153CE]" /><span>Wajib Pangkat / Golongan</span></label>
              <label class="flex items-center gap-2 cursor-pointer"><input id="mm-jab" type="checkbox" ${existing?.wajib_jabatan_unit ? "checked" : ""} class="accent-[#6153CE]" /><span>Wajib Jabatan &amp; Unit Kerja</span></label>
            </div>
          ` : ""}
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" data-close class="btn-pill-soft px-4 py-2 text-xs">Batal</button>
            <button type="submit" class="btn-pill-primary px-5 py-2 text-xs">Simpan</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(m);
    m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => m.remove()));
    m.querySelector("#mm-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        name: m.querySelector("#mm-name").value.trim(),
        sort_order: Number(m.querySelector("#mm-order").value) || 0
      };
      if (isStatus) {
        payload.wajib_nip = m.querySelector("#mm-nip").checked;
        payload.wajib_pangkat = m.querySelector("#mm-rank").checked;
        payload.wajib_jabatan_unit = m.querySelector("#mm-jab").checked;
      }
      const op = existing ? client.from(meta.table).update(payload).eq("id", existing.id) : client.from(meta.table).insert(payload);
      const { error } = await op;
      if (error) showToast(humanizeError(error), "error");
      else { showToast("Data master disimpan.", "success"); m.remove(); renderMasterTab(); }
    });
  }

  // ------------------------------------------------------------------
  // 5. PENGATURAN UMUM PORTAL (app_settings)
  // ------------------------------------------------------------------
  async function renderSettingsTab() {
    const { data, error } = await client.from("app_settings").select("*").eq("id", 1).maybeSingle();
    if (error) { mainArea.innerHTML = `<p class="text-rose-600 text-sm">${escapeHtml(humanizeError(error))}</p>`; return; }
    const s = data || {};
    state.settings = s;

    mainArea.innerHTML = `
      <div class="space-y-5 max-w-3xl">
        <div>
          <h2 class="text-xl font-extrabold text-[#1E1B2E]">Pengaturan Portal</h2>
          <p class="text-xs text-[#6B7280]">Konfigurasi identitas portal, logo, kontak bantuan panitia, dan footer publik.</p>
        </div>
        <form id="settings-form" class="bg-white rounded-2xl border border-[#E9E6F7] p-5 shadow-sm space-y-4 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label class="block sm:col-span-2"><span class="font-bold text-[#374151]">Judul Portal *</span>
              <input id="st-title" required value="${escapeHtml(s.portal_title || "")}" class="form-input mt-1 !text-sm" /></label>
            <label class="block sm:col-span-2"><span class="font-bold text-[#374151]">Tagline Portal</span>
              <input id="st-tagline" value="${escapeHtml(s.portal_tagline || "")}" class="form-input mt-1" /></label>

            <div class="space-y-1.5">
              <span class="font-bold text-[#374151] block">Logo Utama</span>
              <input id="st-logo1-file" type="file" accept="image/*" class="block w-full text-[11px] file:mr-2 file:py-1 file:px-3 file:rounded-full file:border-0 file:bg-[#EEECFC] file:text-[#6153CE]" />
              <input id="st-logo1-url" type="url" value="${escapeHtml(s.logo_url || "")}" placeholder="https://..." class="form-input" />
            </div>
            <div class="space-y-1.5">
              <span class="font-bold text-[#374151] block">Logo Pendamping (Opsional)</span>
              <input id="st-logo2-file" type="file" accept="image/*" class="block w-full text-[11px] file:mr-2 file:py-1 file:px-3 file:rounded-full file:border-0 file:bg-[#EEECFC] file:text-[#6153CE]" />
              <input id="st-logo2-url" type="url" value="${escapeHtml(s.secondary_logo_url || "")}" placeholder="https://..." class="form-input" />
            </div>

            <label class="block sm:col-span-2"><span class="font-bold text-[#374151]">Teks Bantuan (ditampilkan saat sertifikat ditahan / tidak ditemukan)</span>
              <textarea id="st-help" rows="2" class="form-input mt-1">${escapeHtml(s.help_contact_text || "")}</textarea></label>
            <label class="block"><span class="font-bold text-[#374151]">No. WhatsApp Panitia</span>
              <input id="st-wa" value="${escapeHtml(s.help_whatsapp || "")}" placeholder="081234567890" class="form-input mt-1" /></label>
            <label class="block"><span class="font-bold text-[#374151]">Teks Footer / Copyright</span>
              <input id="st-footer" value="${escapeHtml(s.footer_text || "")}" class="form-input mt-1" /></label>
          </div>
          <div class="flex justify-end pt-2">
            <button type="submit" id="st-save-btn" class="btn-pill-primary px-6 py-2.5 text-xs">Simpan Pengaturan</button>
          </div>
        </form>
      </div>
    `;

    const bindUpload = (fileId, targetInputId, prefix) => {
      mainArea.querySelector(fileId).addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const { blob } = await compressImageToWebP(file, 600, 0.9);
          const path = `${prefix}_${Date.now()}.webp`;
          const { error: uErr } = await client.storage.from("portal-assets").upload(path, blob, { contentType: "image/webp", upsert: true });
          if (uErr) throw uErr;
          const { data: pub } = client.storage.from("portal-assets").getPublicUrl(path);
          mainArea.querySelector(targetInputId).value = pub.publicUrl;
          showToast("Logo diunggah!", "success");
        } catch (err) {
          showToast(humanizeError(err), "error");
        }
      });
    };
    bindUpload("#st-logo1-file", "#st-logo1-url", "logo1");
    bindUpload("#st-logo2-file", "#st-logo2-url", "logo2");

    mainArea.querySelector("#settings-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = mainArea.querySelector("#st-save-btn");
      btn.disabled = true;
      const payload = {
        id: 1,
        portal_title: mainArea.querySelector("#st-title").value.trim(),
        portal_tagline: mainArea.querySelector("#st-tagline").value.trim() || null,
        logo_url: mainArea.querySelector("#st-logo1-url").value.trim() || null,
        secondary_logo_url: mainArea.querySelector("#st-logo2-url").value.trim() || null,
        help_contact_text: mainArea.querySelector("#st-help").value.trim() || null,
        help_whatsapp: mainArea.querySelector("#st-wa").value.trim() || null,
        footer_text: mainArea.querySelector("#st-footer").value.trim() || null,
        updated_by: state.user.email
      };
      const { error: sErr } = await client.from("app_settings").upsert(payload, { onConflict: "id" });
      btn.disabled = false;
      if (sErr) showToast(humanizeError(sErr), "error");
      else showToast("Pengaturan portal berhasil disimpan!", "success");
    });
  }

  // Periksa session aktif (persistent login across browser refresh)
  const { data: sessData } = await client.auth.getSession();
  if (sessData && sessData.session && sessData.session.user) {
    state.user = sessData.session.user;
    await enterApp();
  }
});
