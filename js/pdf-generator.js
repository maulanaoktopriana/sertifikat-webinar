/**
 * PDF GENERATOR - HTML5 CANVAS RESOLUSI TINGGI + AUTO-SHRINK + QR + jsPDF A4 LANDSCAPE
 */
(function (window) {
  const localFontState = { loaded: false, available: { tinos: false, carlito: false } };

  const FONT_FAMILY_MAP = {
    "Tinos": { label: "Times New Roman (Tinos)", localKey: "tinos", localFamily: "TinosLocal", webFamily: "Tinos", fallback: "Georgia, serif" },
    "Carlito": { label: "Calibri (Carlito)", localKey: "carlito", localFamily: "CarlitoLocal", webFamily: "Carlito", fallback: "Arial, sans-serif" },
    "Plus Jakarta Sans": { label: "Plus Jakarta Sans", webFamily: "Plus Jakarta Sans", fallback: "sans-serif" },
    "Montserrat": { label: "Montserrat", webFamily: "Montserrat", fallback: "sans-serif" },
    "Poppins": { label: "Poppins", webFamily: "Poppins", fallback: "sans-serif" },
    "Roboto": { label: "Roboto", webFamily: "Roboto", fallback: "sans-serif" }
  };

  async function tryLoadFontFile(familyName, url, weight) {
    try {
      const resp = await fetch(url, { method: "HEAD" });
      if (!resp.ok) return false;
      const face = new FontFace(familyName, `url(${url})`, { weight: String(weight), style: "normal" });
      await face.load();
      document.fonts.add(face);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function ensureLocalFontsLoaded() {
    if (localFontState.loaded) return localFontState.available;
    localFontState.loaded = true;
    const [tr, tb, cr, cb] = await Promise.all([
      tryLoadFontFile("TinosLocal", "fonts/tinos-regular.ttf", 400),
      tryLoadFontFile("TinosLocal", "fonts/tinos-bold.ttf", 700),
      tryLoadFontFile("CarlitoLocal", "fonts/carlito-regular.ttf", 400),
      tryLoadFontFile("CarlitoLocal", "fonts/carlito-bold.ttf", 700)
    ]);
    localFontState.available.tinos = tr || tb;
    localFontState.available.carlito = cr || cb;
    return localFontState.available;
  }

  async function resolveCanvasFontFamily(familyKey, weight) {
    await ensureLocalFontsLoaded();
    const meta = FONT_FAMILY_MAP[familyKey] || FONT_FAMILY_MAP["Carlito"];
    const w = weight === "bold" ? "700" : "400";
    let target = meta.webFamily;
    if (meta.localKey && localFontState.available[meta.localKey]) {
      target = meta.localFamily;
    }
    try {
      await document.fonts.load(`${w} 32px "${target}"`);
    } catch (_) {
      // tetap lanjut dengan fallback browser
    }
    return `"${target}", "${meta.webFamily}", ${meta.fallback}`;
  }

  /** Muat gambar lintas domain aman CORS untuk Canvas */
  function loadImageCORS(url) {
    return new Promise((resolve, reject) => {
      if (!url) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => {
        reject(
          new Error(
            "Gagal memuat gambar latar sertifikat karena masalah URL atau CORS. Pastikan bucket 'certificate-templates' bersifat Public dan mengizinkan CORS."
          )
        );
      };
      // Tambahkan query cache-busting agar browser meminta header CORS segar
      const sep = url.includes("?") ? "&" : "?";
      img.src = /^data:|^blob:/i.test(url) ? url : `${url}${sep}cb=${Date.now()}`;
    });
  }

  /** Render QR Code ke Canvas menggunakan qrcodejs */
  function buildQrCanvas(text, pxSize) {
    return new Promise((resolve) => {
      if (!window.QRCode || !text) {
        resolve(null);
        return;
      }
      const holder = document.createElement("div");
      holder.style.position = "fixed";
      holder.style.left = "-9999px";
      holder.style.top = "-9999px";
      document.body.appendChild(holder);
      try {
        new window.QRCode(holder, {
          text: String(text),
          width: pxSize,
          height: pxSize,
          colorDark: "#141414",
          colorLight: "#FFFFFF",
          correctLevel: window.QRCode.CorrectLevel.M
        });
        setTimeout(() => {
          const qrCanvas = holder.querySelector("canvas");
          const qrImg = holder.querySelector("img");
          if (qrCanvas) {
            const out = document.createElement("canvas");
            out.width = pxSize;
            out.height = pxSize;
            out.getContext("2d").drawImage(qrCanvas, 0, 0, pxSize, pxSize);
            holder.remove();
            resolve(out);
          } else if (qrImg && qrImg.complete) {
            const out = document.createElement("canvas");
            out.width = pxSize;
            out.height = pxSize;
            out.getContext("2d").drawImage(qrImg, 0, 0, pxSize, pxSize);
            holder.remove();
            resolve(out);
          } else if (qrImg) {
            qrImg.onload = () => {
              const out = document.createElement("canvas");
              out.width = pxSize;
              out.height = pxSize;
              out.getContext("2d").drawImage(qrImg, 0, 0, pxSize, pxSize);
              holder.remove();
              resolve(out);
            };
            qrImg.onerror = () => {
              holder.remove();
              resolve(null);
            };
          } else {
            holder.remove();
            resolve(null);
          }
        }, 40);
      } catch (_) {
        holder.remove();
        resolve(null);
      }
    });
  }

  /** Word-wrap teks ke maksimal baris */
  function wrapTextLines(ctx, text, maxWidth) {
    const words = String(text).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const next = `${current} ${words[i]}`;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
    return lines;
  }

  /** Hitung nilai teks field berdasarkan data peserta & opsi prefiks */
  function getFieldTextValue(fieldKey, fieldCfg, record) {
    const val = record ? record[fieldKey] : "";
    if (fieldKey === "submitted_at") {
      if (!val) return "";
      // Jika sudah diformat DD/MM/YYYY HH:mm:ss pakai apa adanya
      if (/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}:\d{2}$/.test(String(val))) return String(val);
      return window.SupabaseApp.formatWIB(val);
    }
    if (fieldKey === "nip") {
      const cleaned = String(val || "").trim();
      if (!cleaned || cleaned === "-" || /^0+$/.test(cleaned.replace(/[^0-9]/g, ""))) {
        return "";
      }
      const hasPrefix = fieldCfg.show_prefix !== false;
      if (hasPrefix && !/^nip\.?\s*/i.test(cleaned)) {
        return `NIP. ${cleaned}`;
      }
      return cleaned;
    }
    const str = String(val || "").trim();
    return str === "-" ? "" : str;
  }

  /** Gambar field teks dengan auto-shrink bertahap & opsi underline */
  function drawAutoShrinkText(ctx, text, fieldCfg, canvasW, canvasH, cssFontFamily) {
    if (!text) return;
    const scale = canvasW / 1000;
    const maxWidth = (Math.max(5, Math.min(100, Number(fieldCfg.max_width_pct) || 60)) / 100) * canvasW;
    const maxLines = Math.max(1, Number(fieldCfg.max_lines) || 1);
    const baseSize = Math.max(8, Number(fieldCfg.font_size_base) || 24);
    const minSize = Math.max(6, Math.min(baseSize, Number(fieldCfg.font_size_min) || 10));
    const weight = fieldCfg.font_weight === "bold" ? "700" : "400";
    const align = ["left", "center", "right"].includes(fieldCfg.text_align) ? fieldCfg.text_align : "center";

    let chosenSize = baseSize;
    let lines = [text];

    while (chosenSize >= minSize) {
      ctx.font = `${weight} ${chosenSize * scale}px ${cssFontFamily}`;
      if (maxLines === 1) {
        const w = ctx.measureText(text).width;
        if (w <= maxWidth || chosenSize <= minSize) {
          lines = [text];
          break;
        }
      } else {
        const wrapped = wrapTextLines(ctx, text, maxWidth);
        const maxLineW = wrapped.reduce((m, ln) => Math.max(m, ctx.measureText(ln).width), 0);
        if ((wrapped.length <= maxLines && maxLineW <= maxWidth) || chosenSize <= minSize) {
          lines = wrapped.slice(0, maxLines);
          // Jika baris terakhir terpotong, gabungkan sisa kata agar tidak hilang
          if (wrapped.length > maxLines) {
            lines[maxLines - 1] = wrapped.slice(maxLines - 1).join(" ");
          }
          break;
        }
      }
      chosenSize -= 0.5;
    }

    const fontPx = chosenSize * scale;
    const lineHeight = fontPx * 1.24;
    const x = (Number(fieldCfg.x) / 100) * canvasW;
    const centerY = (Number(fieldCfg.y) / 100) * canvasH;
    const totalHeight = lines.length * lineHeight;
    const startY = centerY - totalHeight / 2 + lineHeight / 2;

    ctx.font = `${weight} ${fontPx}px ${cssFontFamily}`;
    ctx.fillStyle = fieldCfg.color || "#1E1B2E";
    ctx.textAlign = align;
    ctx.textBaseline = "middle";

    lines.forEach((line, idx) => {
      const ly = startY + idx * lineHeight;
      ctx.fillText(line, x, ly);
      if (fieldCfg.underline) {
        const lw = ctx.measureText(line).width;
        let ux = x;
        if (align === "center") ux = x - lw / 2;
        else if (align === "right") ux = x - lw;
        const uy = ly + fontPx * 0.44;
        ctx.save();
        ctx.strokeStyle = fieldCfg.color || "#1E1B2E";
        ctx.lineWidth = Math.max(1.5, fontPx * 0.055);
        ctx.beginPath();
        ctx.moveTo(ux, uy);
        ctx.lineTo(ux + lw, uy);
        ctx.stroke();
        ctx.restore();
      }
    });
  }

  /** Render sertifikat penuh pada target canvas atau offscreen canvas */
  async function renderCertificateCanvas({ bgUrl, layout, record, enableQr = true, targetCanvas = null, width = null, height = null }) {
    const cfg = window.APP_CONFIG || {};
    const canvasW = width || cfg.CERT_CANVAS_WIDTH || 2970;
    const canvasH = height || cfg.CERT_CANVAS_HEIGHT || 2100;
    const canvas = targetCanvas || document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext("2d");

    // 1. Latar Belakang
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvasW, canvasH);
    if (bgUrl) {
      const bgImg = await loadImageCORS(bgUrl);
      if (bgImg) {
        ctx.drawImage(bgImg, 0, 0, canvasW, canvasH);
      }
    } else {
      // Desain placeholder elegan ketika admin belum mengunggah background
      const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
      grad.addColorStop(0, "#FFF4EE");
      grad.addColorStop(1, "#EEEBFF");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvasW, canvasH);
      ctx.strokeStyle = "#6153CE";
      ctx.lineWidth = canvasW * 0.008;
      ctx.strokeRect(canvasW * 0.03, canvasH * 0.04, canvasW * 0.94, canvasH * 0.92);
      ctx.fillStyle = "#6B7280";
      ctx.font = `600 ${canvasW * 0.018}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("Latar Belakang Sertifikat (A4 Landscape) Belum Diunggah", canvasW / 2, canvasH * 0.14);
    }

    const safeLayout = layout && layout.fields ? layout : window.SupabaseApp.getDefaultCertLayout();
    const fields = safeLayout.fields || {};

    // 2. Render seluruh field teks
    for (const [key, fieldCfg] of Object.entries(fields)) {
      if (!fieldCfg || !fieldCfg.enabled || key === "qr_code") continue;
      const text = getFieldTextValue(key, fieldCfg, record);
      if (!text) continue;
      const cssFont = await resolveCanvasFontFamily(fieldCfg.font_family || "Carlito", fieldCfg.font_weight);
      drawAutoShrinkText(ctx, text, fieldCfg, canvasW, canvasH, cssFont);
    }

    // 3. Render QR Code Verifikasi jika diaktifkan
    if (enableQr && fields.qr_code && fields.qr_code.enabled && record && record.qr_token) {
      const qrCfg = fields.qr_code;
      const sizePct = Math.max(5, Math.min(35, Number(qrCfg.size_pct) || 12));
      const qrPx = Math.round((sizePct / 100) * canvasH);
      const verifyUrl = `${window.SupabaseApp.getAppBaseUrl()}verify.html?code=${encodeURIComponent(record.qr_token)}`;
      const qrCanvas = await buildQrCanvas(verifyUrl, qrPx);
      if (qrCanvas) {
        const qx = (Number(qrCfg.x) / 100) * canvasW - qrPx / 2;
        const qy = (Number(qrCfg.y) / 100) * canvasH - qrPx / 2;
        // Latar putih tipis agar QR mudah dipindai
        const pad = Math.round(qrPx * 0.08);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(qx - pad, qy - pad, qrPx + pad * 2, qrPx + pad * 2);
        ctx.drawImage(qrCanvas, qx, qy, qrPx, qrPx);
      }
    }

    return canvas;
  }

  /** Export Canvas ke PDF A4 Landscape menggunakan jsPDF */
  async function downloadCertificatePdf({ bgUrl, layout, record, enableQr = true, webinarTitle = "Webinar" }) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      throw new Error("Library jsPDF belum termuat. Periksa koneksi internet Anda.");
    }
    const canvas = await renderCertificateCanvas({ bgUrl, layout, record, enableQr });
    const imgData = canvas.toDataURL("image/jpeg", 0.94);
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
    pdf.addImage(imgData, "JPEG", 0, 0, 297, 210);
    const safeWeb = window.SupabaseApp.sanitizeFilename(webinarTitle, "Webinar");
    const safeName = window.SupabaseApp.sanitizeFilename(record.full_name, "Peserta");
    pdf.save(`Sertifikat_${safeWeb}_${safeName}.pdf`);
  }

  /** Buka Modal Preview Sertifikat (dengan tombol Unduh PDF) */
  async function openCertificatePreviewModal({ bgUrl, layout, record, enableQr = true, webinarTitle = "Webinar" }) {
    const existing = document.getElementById("cert-preview-modal");
    if (existing) existing.remove();

    const modal = document.createElement("div");
    modal.id = "cert-preview-modal";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-panel max-w-4xl">
        <div class="flex items-center justify-between px-5 py-4 border-b border-[#E9E6F7]">
          <div>
            <h3 class="text-lg font-bold text-[#1E1B2E]">Pratinjau Sertifikat</h3>
            <p class="text-xs text-[#6B7280] mt-0.5">${window.SupabaseApp.escapeHtml(webinarTitle)} — ${window.SupabaseApp.escapeHtml(record.full_name || "")}</p>
          </div>
          <button type="button" data-close class="w-9 h-9 rounded-full bg-[#F7F6FC] hover:bg-[#EEECFC] text-[#4B5563] flex items-center justify-center font-bold text-lg">×</button>
        </div>
        <div class="p-4 sm:p-6 bg-[#F7F6FC] overflow-y-auto flex-1 flex flex-col items-center justify-center">
          <div id="cert-preview-loader" class="py-16 flex flex-col items-center gap-3 text-sm text-[#6B7280]">
            <span class="spinner-indigo"></span>
            <span>Menyiapkan pratinjau sertifikat resolusi tinggi...</span>
          </div>
          <canvas id="cert-preview-canvas" class="hidden w-full h-auto rounded-xl shadow-lg border border-[#E9E6F7] bg-white"></canvas>
          <p id="cert-preview-error" class="hidden text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-4 mt-2"></p>
        </div>
        <div class="flex flex-wrap items-center justify-end gap-2.5 px-5 py-4 border-t border-[#E9E6F7] bg-white">
          <button type="button" data-close class="btn-pill-soft px-5 py-2.5 text-sm">Tutup</button>
          <button type="button" id="btn-cert-preview-download" disabled class="btn-pill-primary px-6 py-2.5 text-sm inline-flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V3"/></svg>
            <span>Unduh PDF (A4 Landscape)</span>
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", close));
    modal.addEventListener("click", (ev) => { if (ev.target === modal) close(); });

    const canvas = modal.querySelector("#cert-preview-canvas");
    const loader = modal.querySelector("#cert-preview-loader");
    const errEl = modal.querySelector("#cert-preview-error");
    const dlBtn = modal.querySelector("#btn-cert-preview-download");

    try {
      await renderCertificateCanvas({
        bgUrl,
        layout,
        record,
        enableQr,
        targetCanvas: canvas,
        width: 1485,
        height: 1050
      });
      loader.classList.add("hidden");
      canvas.classList.remove("hidden");
      dlBtn.disabled = false;
    } catch (err) {
      loader.classList.add("hidden");
      errEl.textContent = window.SupabaseApp.humanizeError(err);
      errEl.classList.remove("hidden");
    }

    dlBtn.addEventListener("click", async () => {
      const orig = dlBtn.innerHTML;
      dlBtn.disabled = true;
      dlBtn.innerHTML = '<span class="spinner-sm"></span><span>Membuat PDF...</span>';
      try {
        await downloadCertificatePdf({ bgUrl, layout, record, enableQr, webinarTitle });
        window.SupabaseApp.showToast("Sertifikat PDF berhasil diunduh!", "success");
      } catch (err) {
        window.SupabaseApp.showToast(window.SupabaseApp.humanizeError(err), "error");
      } finally {
        dlBtn.disabled = false;
        dlBtn.innerHTML = orig;
      }
    });
  }

  window.CertPDF = {
    FONT_FAMILY_MAP,
    ensureLocalFontsLoaded,
    renderCertificateCanvas,
    downloadCertificatePdf,
    openCertificatePreviewModal
  };
})(window);
