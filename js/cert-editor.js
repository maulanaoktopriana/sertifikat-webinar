/**
 * EDITOR TATA LETAK SERTIFIKAT (CANVAS PERSENTASE INTERAKTIF)
 */
(function (window) {
  const state = {
    webinar: null,
    allWebinars: [],
    layout: null,
    activeField: "full_name",
    simulateLongName: false,
    bgUrl: "",
    bgRatioWarning: "",
    onSaved: null,
    dragKey: null,
    rafId: null
  };

  function getSampleRecord() {
    const appCfg = window.APP_CONFIG || {};
    const fields = state.layout.fields || {};
    const rec = { qr_token: "00000000-0000-4000-8000-000000000001" };
    Object.keys(fields).forEach((k) => {
      if (k !== "qr_code") rec[k] = fields[k].sample || "";
    });
    if (state.webinar) {
      rec.certificate_number = window.SupabaseApp.formatCertNumberPreview(
        state.webinar.cert_number_template,
        state.webinar.cert_start_number || 1,
        state.webinar.cert_digits || 3,
        state.webinar.webinar_date
      );
    }
    if (state.simulateLongName) {
      rec.full_name = appCfg.SIMULATION_LONG_NAME || "Dr. H. Muhammad Fauzan Pratama Wijaya, S.Kom., M.Pd.Si.";
      rec.work_unit = "Dinas Pendidikan dan Kebudayaan Kabupaten Contoh Subbagian Perencanaan & Evaluasi Program";
    }
    return rec;
  }

  function checkImageRatio(url) {
    return new Promise((resolve) => {
      if (!url) { resolve(""); return; }
      const img = new Image();
      img.onload = () => {
        const ratio = img.width / img.height;
        const a4Ratio = 297 / 210; // ~1.4143
        if (Math.abs(ratio - a4Ratio) > 0.05) {
          resolve(`Peringatan rasio: gambar berukuran ${img.width}×${img.height}px (rasio ${ratio.toFixed(3)}:1), tidak sesuai A4 Landscape (${a4Ratio.toFixed(3)}:1). Gambar mungkin sedikit tertarik.`);
        } else {
          resolve("");
        }
      };
      img.onerror = () => resolve("");
      img.src = url;
    });
  }

  function mergeWithDefaults(rawLayout) {
    const base = window.SupabaseApp.getDefaultCertLayout();
    if (!rawLayout || !rawLayout.fields) return base;
    Object.keys(base.fields).forEach((key) => {
      if (rawLayout.fields[key]) {
        base.fields[key] = { ...base.fields[key], ...rawLayout.fields[key] };
      }
    });
    return base;
  }

  function scheduleRender(modal) {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = requestAnimationFrame(async () => {
      const canvas = modal.querySelector("#ce-canvas");
      if (!canvas) return;
      try {
        await window.CertPDF.renderCertificateCanvas({
          bgUrl: state.bgUrl,
          layout: state.layout,
          record: getSampleRecord(),
          enableQr: Boolean(state.webinar.enable_qr),
          targetCanvas: canvas,
          width: 1188,
          height: 840
        });
      } catch (err) {
        const warn = modal.querySelector("#ce-ratio-warning");
        if (warn) {
          warn.textContent = window.SupabaseApp.humanizeError(err);
          warn.classList.remove("hidden");
        }
      }
      renderDragHandles(modal);
    });
  }

  function renderDragHandles(modal) {
    const stage = modal.querySelector("#ce-stage");
    if (!stage) return;
    stage.querySelectorAll(".cert-drag-handle").forEach((el) => el.remove());
    const fields = state.layout.fields || {};
    Object.entries(fields).forEach(([key, cfg]) => {
      if (!cfg.enabled) return;
      const handle = document.createElement("button");
      handle.type = "button";
      handle.className = `cert-drag-handle ${state.activeField === key ? "active" : ""}`;
      handle.style.left = `${cfg.x}%`;
      handle.style.top = `${cfg.y}%`;
      handle.textContent = key === "qr_code" ? "QR" : cfg.label;
      handle.dataset.fieldKey = key;
      handle.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        state.dragKey = key;
        state.activeField = key;
        handle.setPointerCapture(ev.pointerId);
        renderFieldList(modal);
        renderPropertyPanel(modal);
        renderDragHandles(modal);
      });
      handle.addEventListener("pointermove", (ev) => {
        if (state.dragKey !== key) return;
        const rect = stage.getBoundingClientRect();
        const xPct = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
        const yPct = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
        state.layout.fields[key].x = Math.round(xPct * 10) / 10;
        state.layout.fields[key].y = Math.round(yPct * 10) / 10;
        handle.style.left = `${state.layout.fields[key].x}%`;
        handle.style.top = `${state.layout.fields[key].y}%`;
        const xInput = modal.querySelector("#ce-prop-x");
        const yInput = modal.querySelector("#ce-prop-y");
        if (xInput) xInput.value = state.layout.fields[key].x;
        if (yInput) yInput.value = state.layout.fields[key].y;
        scheduleRender(modal);
      });
      handle.addEventListener("pointerup", () => {
        state.dragKey = null;
      });
      stage.appendChild(handle);
    });
  }

  function renderFieldList(modal) {
    const listEl = modal.querySelector("#ce-field-list");
    if (!listEl) return;
    listEl.innerHTML = Object.entries(state.layout.fields).map(([key, cfg]) => `
      <div class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border ${state.activeField === key ? "bg-[#EEECFC] border-[#6153CE]" : "bg-white border-[#ECEAF5]"}">
        <button type="button" data-select-field="${key}" class="text-left text-xs font-semibold flex-1 ${state.activeField === key ? "text-[#4F42B8]" : "text-[#374151]"}">
          ${window.SupabaseApp.escapeHtml(cfg.label)}
        </button>
        <input type="checkbox" data-toggle-field="${key}" ${cfg.enabled ? "checked" : ""} class="w-4 h-4 accent-[#6153CE] cursor-pointer" title="Aktifkan/nonaktifkan elemen" />
      </div>
    `).join("");

    listEl.querySelectorAll("[data-select-field]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeField = btn.dataset.selectField;
        renderFieldList(modal);
        renderPropertyPanel(modal);
        renderDragHandles(modal);
      });
    });

    listEl.querySelectorAll("[data-toggle-field]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const key = chk.dataset.toggleField;
        state.layout.fields[key].enabled = chk.checked;
        scheduleRender(modal);
      });
    });
  }

  function renderPropertyPanel(modal) {
    const panel = modal.querySelector("#ce-prop-panel");
    if (!panel) return;
    const key = state.activeField;
    const cfg = state.layout.fields[key];
    if (!cfg) return;

    if (key === "qr_code") {
      panel.innerHTML = `
        <h4 class="text-xs font-bold uppercase tracking-wide text-[#6153CE] mb-3">Properti: ${window.SupabaseApp.escapeHtml(cfg.label)}</h4>
        <div class="grid grid-cols-2 gap-3 text-xs">
          <label class="block"><span class="font-semibold text-[#374151]">Posisi X (%)</span>
            <input id="ce-prop-x" type="number" step="0.5" min="0" max="100" value="${cfg.x}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
          <label class="block"><span class="font-semibold text-[#374151]">Posisi Y (%)</span>
            <input id="ce-prop-y" type="number" step="0.5" min="0" max="100" value="${cfg.y}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
          <label class="block col-span-2"><span class="font-semibold text-[#374151]">Ukuran QR (% tinggi halaman)</span>
            <input id="ce-prop-qrsize" type="number" step="0.5" min="5" max="30" value="${cfg.size_pct || 12}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
        </div>
        <p class="text-[11px] text-[#6B7280] mt-3">QR Code otomatis mengarah ke <code>verify.html?code=&lt;qr_token&gt;</code>.</p>
      `;
      panel.querySelector("#ce-prop-x").addEventListener("input", (e) => { cfg.x = Number(e.target.value) || 0; scheduleRender(modal); });
      panel.querySelector("#ce-prop-y").addEventListener("input", (e) => { cfg.y = Number(e.target.value) || 0; scheduleRender(modal); });
      panel.querySelector("#ce-prop-qrsize").addEventListener("input", (e) => { cfg.size_pct = Number(e.target.value) || 12; scheduleRender(modal); });
      return;
    }

    const fontOptions = Object.entries(window.CertPDF.FONT_FAMILY_MAP)
      .map(([fk, meta]) => `<option value="${fk}" ${cfg.font_family === fk ? "selected" : ""}>${window.SupabaseApp.escapeHtml(meta.label)}</option>`)
      .join("");

    panel.innerHTML = `
      <h4 class="text-xs font-bold uppercase tracking-wide text-[#6153CE] mb-3">Properti: ${window.SupabaseApp.escapeHtml(cfg.label)}</h4>
      <div class="grid grid-cols-2 gap-2.5 text-xs">
        <label class="block"><span class="font-semibold text-[#374151]">Posisi X (%)</span>
          <input id="ce-prop-x" type="number" step="0.5" min="0" max="100" value="${cfg.x}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
        <label class="block"><span class="font-semibold text-[#374151]">Posisi Y (%)</span>
          <input id="ce-prop-y" type="number" step="0.5" min="0" max="100" value="${cfg.y}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
        <label class="block col-span-2"><span class="font-semibold text-[#374151]">Lebar Kotak Maks (%)</span>
          <input id="ce-prop-maxw" type="number" step="1" min="10" max="100" value="${cfg.max_width_pct || 60}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
        <label class="block col-span-2"><span class="font-semibold text-[#374151]">Font Family</span>
          <select id="ce-prop-font" class="form-input mt-1 !py-1.5 !text-xs">${fontOptions}</select></label>
        <label class="block"><span class="font-semibold text-[#374151]">Ukuran Dasar</span>
          <input id="ce-prop-size" type="number" min="8" max="96" value="${cfg.font_size_base || 24}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
        <label class="block"><span class="font-semibold text-[#374151]">Ukuran Min (Shrink)</span>
          <input id="ce-prop-sizemin" type="number" min="6" max="60" value="${cfg.font_size_min || 10}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
        <label class="block"><span class="font-semibold text-[#374151]">Ketebalan</span>
          <select id="ce-prop-weight" class="form-input mt-1 !py-1.5 !text-xs">
            <option value="normal" ${cfg.font_weight !== "bold" ? "selected" : ""}>Regular</option>
            <option value="bold" ${cfg.font_weight === "bold" ? "selected" : ""}>Bold</option>
          </select></label>
        <label class="block"><span class="font-semibold text-[#374151]">Perataan</span>
          <select id="ce-prop-align" class="form-input mt-1 !py-1.5 !text-xs">
            <option value="left" ${cfg.text_align === "left" ? "selected" : ""}>Kiri</option>
            <option value="center" ${cfg.text_align === "center" || !cfg.text_align ? "selected" : ""}>Tengah</option>
            <option value="right" ${cfg.text_align === "right" ? "selected" : ""}>Kanan</option>
          </select></label>
        <label class="block"><span class="font-semibold text-[#374151]">Maks Baris</span>
          <input id="ce-prop-lines" type="number" min="1" max="5" value="${cfg.max_lines || 1}" class="form-input mt-1 !py-1.5 !text-xs" /></label>
        <label class="block"><span class="font-semibold text-[#374151]">Warna Teks</span>
          <input id="ce-prop-color" type="color" value="${cfg.color || "#1E1B2E"}" class="w-full h-9 mt-1 rounded-lg border border-[#E2DEF2] cursor-pointer" /></label>
        <label class="flex items-center gap-2 col-span-2 pt-1 cursor-pointer">
          <input id="ce-prop-underline" type="checkbox" ${cfg.underline ? "checked" : ""} class="w-4 h-4 accent-[#6153CE]" />
          <span class="font-semibold text-[#374151]">Garis Bawah (Underline)</span>
        </label>
        ${key === "nip" ? `
          <label class="flex items-center gap-2 col-span-2 cursor-pointer">
            <input id="ce-prop-prefix" type="checkbox" ${cfg.show_prefix !== false ? "checked" : ""} class="w-4 h-4 accent-[#6153CE]" />
            <span class="font-semibold text-[#374151]">Prefiks otomatis "NIP. " (hilang bila kosong/-)</span>
          </label>
        ` : ""}
      </div>
    `;

    const bind = (id, fn, evt = "input") => {
      const el = panel.querySelector(id);
      if (el) el.addEventListener(evt, (e) => { fn(e.target); scheduleRender(modal); });
    };
    bind("#ce-prop-x", (t) => { cfg.x = Number(t.value) || 0; });
    bind("#ce-prop-y", (t) => { cfg.y = Number(t.value) || 0; });
    bind("#ce-prop-maxw", (t) => { cfg.max_width_pct = Number(t.value) || 60; });
    bind("#ce-prop-font", (t) => { cfg.font_family = t.value; }, "change");
    bind("#ce-prop-size", (t) => { cfg.font_size_base = Number(t.value) || 24; });
    bind("#ce-prop-sizemin", (t) => { cfg.font_size_min = Number(t.value) || 10; });
    bind("#ce-prop-weight", (t) => { cfg.font_weight = t.value; }, "change");
    bind("#ce-prop-align", (t) => { cfg.text_align = t.value; }, "change");
    bind("#ce-prop-lines", (t) => { cfg.max_lines = Math.max(1, Number(t.value) || 1); });
    bind("#ce-prop-color", (t) => { cfg.color = t.value; });
    bind("#ce-prop-underline", (t) => { cfg.underline = t.checked; }, "change");
    bind("#ce-prop-prefix", (t) => { cfg.show_prefix = t.checked; }, "change");
  }

  async function openCertEditor(webinar, allWebinars, onSaved) {
    state.webinar = { ...webinar };
    state.allWebinars = allWebinars || [];
    state.layout = mergeWithDefaults(webinar.cert_layout);
    state.activeField = "full_name";
    state.simulateLongName = false;
    state.bgUrl = webinar.cert_bg_url || "";
    state.onSaved = onSaved || null;

    const existing = document.getElementById("cert-editor-modal");
    if (existing) existing.remove();

    const copyOptions = state.allWebinars
      .filter((w) => w.id !== webinar.id && w.cert_layout && w.cert_layout.fields)
      .map((w) => `<option value="${w.id}">${window.SupabaseApp.escapeHtml(w.title)}</option>`)
      .join("");

    const modal = document.createElement("div");
    modal.id = "cert-editor-modal";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-panel max-w-6xl !max-h-[95vh]">
        <div class="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-[#E9E6F7] bg-white">
          <div>
            <h3 class="text-base sm:text-lg font-bold text-[#1E1B2E]">Editor Sertifikat A4 Landscape</h3>
            <p class="text-xs text-[#6B7280]">${window.SupabaseApp.escapeHtml(webinar.title)}</p>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="ce-btn-testpdf" class="btn-pill-soft px-3.5 py-2 text-xs">Preview PDF Uji Coba</button>
            <button type="button" id="ce-btn-save" class="btn-pill-primary px-4 py-2 text-xs">Simpan Tata Letak</button>
            <button type="button" data-close class="w-8 h-8 rounded-full bg-[#F7F6FC] hover:bg-[#EEECFC] font-bold text-lg text-[#4B5563]">×</button>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-4 bg-[#F7F6FC]">
          <div id="ce-ratio-warning" class="hidden mb-3 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-medium"></div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <!-- Panel Kiri: Background & Daftar Elemen -->
            <div class="lg:col-span-3 space-y-3">
              <div class="bg-white rounded-2xl border border-[#E9E6F7] p-3.5 space-y-2.5">
                <h4 class="text-xs font-bold uppercase tracking-wide text-[#1E1B2E]">Template Latar (PNG/JPG)</h4>
                <input type="file" id="ce-bg-file" accept="image/png,image/jpeg,image/webp" class="block w-full text-xs text-[#4B5563] file:mr-2 file:py-1.5 file:px-3 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-[#EEECFC] file:text-[#6153CE] hover:file:bg-[#E1DCFA]" />
                <input type="url" id="ce-bg-url" placeholder="Atau tempel URL gambar publik..." value="${window.SupabaseApp.escapeHtml(state.bgUrl)}" class="form-input !py-1.5 !text-xs" />
                ${copyOptions ? `
                  <div class="pt-1 border-t border-[#F0EDF8]">
                    <label class="text-[11px] font-semibold text-[#6B7280] block mb-1">Salin Tata Letak dari Webinar Lain</label>
                    <select id="ce-copy-select" class="form-input !py-1.5 !text-xs">
                      <option value="">— Pilih Webinar —</option>
                      ${copyOptions}
                    </select>
                  </div>
                ` : ""}
              </div>

              <div class="bg-white rounded-2xl border border-[#E9E6F7] p-3.5">
                <div class="flex items-center justify-between mb-2">
                  <h4 class="text-xs font-bold uppercase tracking-wide text-[#1E1B2E]">Elemen Teks & QR</h4>
                </div>
                <div id="ce-field-list" class="space-y-1.5 max-h-60 overflow-y-auto pr-1"></div>
              </div>
            </div>

            <!-- Panel Tengah: Kanvas Interaktif -->
            <div class="lg:col-span-6 space-y-3">
              <div class="bg-white rounded-2xl border border-[#E9E6F7] p-3">
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <span class="text-xs text-[#6B7280]">Seret label ungu langsung di kanvas untuk mengubah posisi (%).</span>
                  <label class="inline-flex items-center gap-2 text-xs font-semibold text-[#4F42B8] bg-[#EEECFC] px-3 py-1 rounded-full cursor-pointer">
                    <input type="checkbox" id="ce-sim-long" class="accent-[#6153CE]" />
                    <span>Simulasi Nama Panjang (55 kar.)</span>
                  </label>
                </div>
                <div id="ce-stage" class="cert-stage-wrap">
                  <canvas id="ce-canvas"></canvas>
                </div>
              </div>
            </div>

            <!-- Panel Kanan: Properti Elemen Terpilih -->
            <div class="lg:col-span-3">
              <div id="ce-prop-panel" class="bg-white rounded-2xl border border-[#E9E6F7] p-3.5"></div>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", close));

    const warnEl = modal.querySelector("#ce-ratio-warning");
    const updateWarning = (msg) => {
      if (msg) { warnEl.textContent = msg; warnEl.classList.remove("hidden"); }
      else { warnEl.classList.add("hidden"); }
    };

    if (state.bgUrl) {
      updateWarning(await checkImageRatio(state.bgUrl));
    }

    // Upload background resolusi tinggi ke bucket certificate-templates
    modal.querySelector("#ce-bg-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!window.SupabaseApp.client) {
        window.SupabaseApp.showToast("Supabase belum dikonfigurasi.", "error");
        return;
      }
      window.SupabaseApp.showToast("Mengunggah latar sertifikat...", "info", 2500);
      try {
        const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
        const filePath = `cert_${webinar.id}_${Date.now()}.${ext}`;
        const { error: upErr } = await window.SupabaseApp.client.storage
          .from("certificate-templates")
          .upload(filePath, file, { upsert: true, contentType: file.type || "image/png" });
        if (upErr) throw upErr;
        const { data: pub } = window.SupabaseApp.client.storage
          .from("certificate-templates")
          .getPublicUrl(filePath);
        state.bgUrl = pub.publicUrl;
        modal.querySelector("#ce-bg-url").value = state.bgUrl;
        updateWarning(await checkImageRatio(state.bgUrl));
        scheduleRender(modal);
        window.SupabaseApp.showToast("Latar sertifikat berhasil diunggah!", "success");
      } catch (err) {
        window.SupabaseApp.showToast(window.SupabaseApp.humanizeError(err), "error");
      }
    });

    modal.querySelector("#ce-bg-url").addEventListener("change", async (e) => {
      state.bgUrl = e.target.value.trim();
      updateWarning(await checkImageRatio(state.bgUrl));
      scheduleRender(modal);
    });

    const copySel = modal.querySelector("#ce-copy-select");
    if (copySel) {
      copySel.addEventListener("change", () => {
        const srcId = Number(copySel.value);
        const src = state.allWebinars.find((w) => w.id === srcId);
        if (!src || !src.cert_layout) return;
        state.layout = mergeWithDefaults(src.cert_layout);
        renderFieldList(modal);
        renderPropertyPanel(modal);
        scheduleRender(modal);
        window.SupabaseApp.showToast(`Tata letak disalin dari "${src.title}". Jangan lupa klik Simpan.`, "success");
      });
    }

    modal.querySelector("#ce-sim-long").addEventListener("change", (e) => {
      state.simulateLongName = e.target.checked;
      scheduleRender(modal);
    });

    modal.querySelector("#ce-btn-testpdf").addEventListener("click", async () => {
      await window.CertPDF.openCertificatePreviewModal({
        bgUrl: state.bgUrl,
        layout: state.layout,
        record: getSampleRecord(),
        enableQr: Boolean(state.webinar.enable_qr),
        webinarTitle: `UJI_COBA_${webinar.title}`
      });
    });

    modal.querySelector("#ce-btn-save").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Menyimpan...";
      try {
        const { error } = await window.SupabaseApp.client
          .from("webinars")
          .update({
            cert_bg_url: state.bgUrl || null,
            cert_layout: state.layout
          })
          .eq("id", webinar.id);
        if (error) throw error;
        window.SupabaseApp.showToast("Tata letak sertifikat berhasil disimpan!", "success");
        if (typeof state.onSaved === "function") state.onSaved();
        close();
      } catch (err) {
        window.SupabaseApp.showToast(window.SupabaseApp.humanizeError(err), "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Simpan Tata Letak";
      }
    });

    renderFieldList(modal);
    renderPropertyPanel(modal);
    scheduleRender(modal);
  }

  window.CertEditor = { openCertEditor };
})(window);
