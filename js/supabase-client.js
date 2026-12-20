/**
 * INISIALISASI SUPABASE CLIENT & UTILITAS BERSAMA
 */
(function (window) {
  const cfg = window.APP_CONFIG || {};
  const isConfigured =
    typeof cfg.SUPABASE_URL === "string" &&
    cfg.SUPABASE_URL.startsWith("https://") &&
    !cfg.SUPABASE_URL.includes("YOUR_PROJECT_REF") &&
    typeof cfg.SUPABASE_ANON_KEY === "string" &&
    cfg.SUPABASE_ANON_KEY.length > 20 &&
    !cfg.SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY");

  let client = null;
  if (isConfigured && window.supabase && typeof window.supabase.createClient === "function") {
    client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }

  /** Escape HTML untuk mencegah XSS */
  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Validasi URL aman (mencegah skema javascript:) */
  function safeUrl(url) {
    if (!url) return "";
    const trimmed = String(url).trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith("/") || trimmed.startsWith("./")) return trimmed;
    return "";
  }

  /** Sanitasi nama file untuk unduhan PDF / Excel */
  function sanitizeFilename(text, fallback = "Dokumen") {
    const cleaned = String(text || fallback)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9\s_-]/g, "")
      .trim()
      .replace(/\s+/g, "_")
      .slice(0, 64);
    return cleaned || fallback;
  }

  /** Format TIMESTAMPTZ menjadi DD/MM/YYYY HH:mm:ss WIB */
  function formatWIB(dateInput) {
    if (!dateInput) return "-";
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return String(dateInput);
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).formatToParts(d);
    const map = {};
    parts.forEach((p) => { map[p.type] = p.value; });
    const hh = map.hour === "24" ? "00" : map.hour;
    return `${map.day}/${map.month}/${map.year} ${hh}:${map.minute}:${map.second}`;
  }

  /** Format tanggal YYYY-MM-DD menjadi "20 Desember 2026" */
  function formatDateID(dateStr) {
    if (!dateStr) return "-";
    const d = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))
      ? new Date(`${dateStr}T00:00:00+07:00`)
      : new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric"
    }).format(d);
  }

  /** Konversi input TIMESTAMPTZ ke nilai <input type="datetime-local"> dalam WIB */
  function toWIBDateTimeLocal(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(d);
    const map = {};
    parts.forEach((p) => { map[p.type] = p.value; });
    const hh = map.hour === "24" ? "00" : map.hour;
    return `${map.year}-${map.month}-${map.day}T${hh}:${map.minute}`;
  }

  /** Konversi nilai <input type="datetime-local"> (dianggap WIB) menjadi ISO UTC+7 */
  function fromWIBDateTimeLocal(localStr) {
    if (!localStr || !localStr.trim()) return null;
    const normalized = localStr.trim().length === 16 ? `${localStr.trim()}:00` : localStr.trim();
    return `${normalized}+07:00`;
  }

  /** Hitung status jendela waktu absensi untuk tampilan UI (server tetap memvalidasi ulang) */
  function getAttendanceWindowStatus(webinar) {
    if (!webinar) return { state: "closed", label: "Ditutup" };
    if (webinar.attendance_override === "open") {
      return { state: "open", label: "Dibuka" };
    }
    if (webinar.attendance_override === "closed") {
      return { state: "closed", label: "Ditutup" };
    }
    const now = Date.now();
    const start = webinar.attendance_start ? new Date(webinar.attendance_start).getTime() : null;
    const end = webinar.attendance_end ? new Date(webinar.attendance_end).getTime() : null;
    if (start && now < start) {
      return { state: "upcoming", label: "Belum Dibuka" };
    }
    if (end && now > end) {
      return { state: "closed", label: "Selesai / Ditutup" };
    }
    return { state: "open", label: "Dibuka" };
  }

  /** Format nomor sertifikat preview (sinkron dengan helper SQL format_cert_number) */
  function formatCertNumberPreview(template, seq, digits, dateStr) {
    const romans = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
    const d = dateStr ? new Date(`${dateStr}T00:00:00+07:00`) : new Date();
    const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const monthIdx = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", month: "numeric" }).format(validDate)
    ) - 1;
    const year = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", year: "numeric" }).format(validDate);
    const monthStr = String(monthIdx + 1).padStart(2, "0");
    const noStr = String(Math.max(1, Number(seq) || 1)).padStart(Math.max(1, Number(digits) || 3), "0");
    return String(template || "{{NO}}/WEB/{{BULAN_ROMAWI}}/{{TAHUN}}")
      .replaceAll("{{NO}}", noStr)
      .replaceAll("{{BULAN_ROMAWI}}", romans[monthIdx] || "I")
      .replaceAll("{{BULAN}}", monthStr)
      .replaceAll("{{TAHUN}}", year);
  }

  /** Base URL folder aplikasi (aman untuk GitHub Pages subpath) */
  function getAppBaseUrl() {
    const { origin, pathname } = window.location;
    const dir = pathname.substring(0, pathname.lastIndexOf("/") + 1);
    return `${origin}${dir}`;
  }

  /** Render bintang rating HTML */
  function renderStars(avg, sizeClass = "w-4 h-4") {
    const value = Number(avg) || 0;
    let html = '<span class="inline-flex items-center gap-0.5" aria-label="Rating ' + value.toFixed(1) + '">';
    for (let i = 1; i <= 5; i++) {
      const filled = value >= i - 0.25;
      html += `<svg class="${sizeClass} ${filled ? "star-filled" : "star-empty"}" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/>
      </svg>`;
    }
    html += "</span>";
    return html;
  }

  /** Kompresi gambar cover/logo ke WebP di browser */
  async function compressImageToWebP(file, maxWidth = 1200, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Gagal membaca berkas gambar."));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error("Format gambar tidak didukung."));
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              if (!blob) reject(new Error("Gagal mengonversi gambar ke WebP."));
              else resolve({ blob, width: w, height: h });
            },
            "image/webp",
            quality
          );
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /** Format nomor WhatsApp menjadi tautan wa.me */
  function buildWaLink(phone, message = "") {
    if (!phone) return "";
    let digits = String(phone).replace(/[^0-9]/g, "");
    if (!digits) return "";
    if (digits.startsWith("0")) digits = "62" + digits.slice(1);
    else if (digits.startsWith("8")) digits = "62" + digits;
    const qs = message ? `?text=${encodeURIComponent(message)}` : "";
    return `https://wa.me/${digits}${qs}`;
  }

  /** Notifikasi Toast */
  function showToast(message, type = "info", duration = 4000) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      document.body.appendChild(container);
    }
    const styles = {
      success: "bg-emerald-600 text-white",
      error: "bg-rose-600 text-white",
      warning: "bg-amber-500 text-white",
      info: "bg-[#241F42] text-white"
    };
    const item = document.createElement("div");
    item.className = `toast-item ${styles[type] || styles.info}`;
    const textSpan = document.createElement("span");
    textSpan.textContent = message;
    textSpan.className = "flex-1 leading-snug";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "×";
    closeBtn.className = "text-white/80 hover:text-white font-bold text-lg leading-none px-1";
    closeBtn.addEventListener("click", () => item.remove());
    item.appendChild(textSpan);
    item.appendChild(closeBtn);
    container.appendChild(item);
    setTimeout(() => {
      item.style.opacity = "0";
      item.style.transition = "opacity 0.25s ease";
      setTimeout(() => item.remove(), 260);
    }, duration);
  }

  /** Terjemahan pesan error ramah pengguna */
  function humanizeError(err) {
    if (!err) return "Terjadi kesalahan yang tidak diketahui.";
    const msg = typeof err === "string" ? err : err.message || JSON.stringify(err);
    if (msg.includes("permission denied")) {
      return "Akses ditolak database (permission denied). Pastikan schema.sql sudah dijalankan lengkap beserta GRANT.";
    }
    if (msg.includes("Failed to fetch")) {
      return "Tidak dapat terhubung ke server Supabase. Periksa koneksi internet dan SUPABASE_URL di js/config.js.";
    }
    if (msg.includes("Invalid login credentials")) {
      return "Email atau password administrator tidak sesuai.";
    }
    return msg;
  }

  /** Masking teks sensitif di UI kartu bila diperlukan */
  function maskEmail(email) {
    if (!email || !email.includes("@")) return "-";
    const [u, d] = email.split("@");
    return `${u.slice(0, 2)}***@${d}`;
  }

  /** Layout default sertifikat baru */
  function getDefaultCertLayout() {
    return {
      fields: {
        certificate_number: {
          enabled: true, label: "Nomor Sertifikat", sample: "001/WEB/XII/2026",
          x: 50, y: 24, max_width_pct: 60, font_family: "Carlito",
          font_size_base: 20, font_size_min: 11, font_weight: "normal",
          text_align: "center", color: "#2D2A44", underline: false, max_lines: 1
        },
        full_name: {
          enabled: true, label: "Nama Lengkap", sample: "Dr. Budi Santoso, S.Kom., M.T.",
          x: 50, y: 45, max_width_pct: 72, font_family: "Tinos",
          font_size_base: 42, font_size_min: 18, font_weight: "bold",
          text_align: "center", color: "#1E1B2E", underline: false, max_lines: 1
        },
        nip: {
          enabled: true, label: "NIP", sample: "198910222022031001", show_prefix: true,
          x: 50, y: 52, max_width_pct: 55, font_family: "Carlito",
          font_size_base: 20, font_size_min: 12, font_weight: "normal",
          text_align: "center", color: "#374151", underline: false, max_lines: 1
        },
        employment_status: {
          enabled: false, label: "Status Kepegawaian", sample: "PNS",
          x: 50, y: 56.5, max_width_pct: 50, font_family: "Carlito",
          font_size_base: 18, font_size_min: 11, font_weight: "normal",
          text_align: "center", color: "#374151", underline: false, max_lines: 1
        },
        rank_grade: {
          enabled: false, label: "Pangkat / Golongan", sample: "Penata Muda (III/a)",
          x: 50, y: 60, max_width_pct: 55, font_family: "Carlito",
          font_size_base: 18, font_size_min: 11, font_weight: "normal",
          text_align: "center", color: "#374151", underline: false, max_lines: 1
        },
        position: {
          enabled: false, label: "Jabatan", sample: "Ahli Pertama Pranata Komputer",
          x: 50, y: 63.5, max_width_pct: 60, font_family: "Carlito",
          font_size_base: 18, font_size_min: 11, font_weight: "normal",
          text_align: "center", color: "#374151", underline: false, max_lines: 2
        },
        work_unit: {
          enabled: true, label: "Unit Kerja", sample: "Dinas Pendidikan Kabupaten Ciamis",
          x: 50, y: 58, max_width_pct: 68, font_family: "Carlito",
          font_size_base: 20, font_size_min: 11, font_weight: "normal",
          text_align: "center", color: "#374151", underline: false, max_lines: 2
        },
        email: {
          enabled: false, label: "Email", sample: "peserta@instansi.go.id",
          x: 50, y: 67, max_width_pct: 55, font_family: "Carlito",
          font_size_base: 15, font_size_min: 10, font_weight: "normal",
          text_align: "center", color: "#4B5563", underline: false, max_lines: 1
        },
        whatsapp: {
          enabled: false, label: "No. WhatsApp", sample: "081234567890",
          x: 50, y: 71, max_width_pct: 40, font_family: "Carlito",
          font_size_base: 15, font_size_min: 10, font_weight: "normal",
          text_align: "center", color: "#4B5563", underline: false, max_lines: 1
        },
        submitted_at: {
          enabled: true, label: "Timestamp Presensi", sample: "20/12/2026 09:30:15",
          x: 16, y: 90, max_width_pct: 28, font_family: "Carlito",
          font_size_base: 14, font_size_min: 9, font_weight: "normal",
          text_align: "center", color: "#4B5563", underline: false, max_lines: 1
        },
        qr_code: {
          enabled: true, label: "QR Code Verifikasi",
          x: 88, y: 84, size_pct: 12
        }
      }
    };
  }

  window.SupabaseApp = {
    client,
    isConfigured,
    escapeHtml,
    safeUrl,
    sanitizeFilename,
    formatWIB,
    formatDateID,
    toWIBDateTimeLocal,
    fromWIBDateTimeLocal,
    getAttendanceWindowStatus,
    formatCertNumberPreview,
    getAppBaseUrl,
    renderStars,
    compressImageToWebP,
    buildWaLink,
    showToast,
    humanizeError,
    maskEmail,
    getDefaultCertLayout
  };
})(window);
