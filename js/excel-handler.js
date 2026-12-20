/**
 * EXCEL HANDLER - SHEETJS IMPORT (COLUMN MAPPER, STRING NIP/WA, CHUNKING, UNDO BATCH) & EXPORT
 */
(function (window) {
  const TARGET_FIELDS = [
    { key: "", label: "— Abaikan kolom —" },
    { key: "submitted_at", label: "Timestamp Presensi" },
    { key: "full_name", label: "Nama Lengkap *" },
    { key: "employment_status", label: "Status Kepegawaian" },
    { key: "nip", label: "NIP (teks murni 18 digit)" },
    { key: "rank_grade", label: "Pangkat / Golongan" },
    { key: "position", label: "Jabatan" },
    { key: "work_unit", label: "Unit Kerja / Instansi" },
    { key: "email", label: "Alamat Email" },
    { key: "whatsapp", label: "No. WhatsApp (teks murni)" },
    { key: "certificate_number", label: "Nomor Sertifikat (Opsional)" }
  ];

  function autoGuessField(headerText) {
    const h = String(headerText || "").toLowerCase().trim();
    if (/timestamp|waktu|tanggal\s*isi/.test(h)) return "submitted_at";
    if (/nomor\s*sertifikat|no\.?\s*sertifikat|cert/.test(h)) return "certificate_number";
    if (/^nip\b|nomor\s*induk/.test(h)) return "nip";
    if (/pangkat|golongan|\bgol\b/.test(h)) return "rank_grade";
    if (/jabatan|posisi/.test(h)) return "position";
    if (/unit\s*kerja|instansi|skpd|sekolah|opd/.test(h)) return "work_unit";
    if (/status\s*kepeg|peserta\s*kegiatan|jenis\s*pegawai|\bstatus\b/.test(h)) return "employment_status";
    if (/email|e-mail|surel/.test(h)) return "email";
    if (/whatsapp|\bwa\b|\bhp\b|telepon|telp|no\.?\s*hp/.test(h)) return "whatsapp";
    if (/nama/.test(h)) return "full_name";
    return "";
  }

  /** Baca nilai sel SheetJS sebagai string murni agar NIP & WA berawalan 0 tidak rusak */
  function readCellAsSafeString(cell) {
    if (!cell || cell.v === null || cell.v === undefined) return "";
    if (cell.t === "s") return String(cell.v).trim();
    if (cell.t === "b") return cell.v ? "TRUE" : "FALSE";
    if (cell.t === "n") {
      // Gunakan formatted text (cell.w) bila tidak berformat notasi ilmiah
      if (cell.w && !/[eE][+-]?\d+/.test(String(cell.w))) {
        return String(cell.w).trim();
      }
      // Jika integer besar terdeteksi ilmiah, konversi fullwide tanpa pemisah ribuan
      const num = Number(cell.v);
      if (Number.isFinite(num)) {
        if (Math.abs(num) >= 1e9 && Math.floor(num) === num) {
          return num.toLocaleString("fullwide", { useGrouping: false });
        }
        return String(cell.v);
      }
    }
    return String(cell.w || cell.v || "").trim();
  }

  /** Baca file Excel/CSV menjadi matriks { headers, rows, rawCells } */
  function parseSpreadsheetFile(file) {
    return new Promise((resolve, reject) => {
      if (!window.XLSX) { reject(new Error("Library SheetJS (xlsx) belum termuat.")); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Gagal membaca file."));
      reader.onload = (ev) => {
        try {
          const data = new Uint8Array(ev.target.result);
          const wb = window.XLSX.read(data, { type: "array", raw: true, cellDates: false, cellText: true });
          const sheetName = wb.SheetNames[0];
          const sheet = wb.Sheets[sheetName];
          const ref = sheet["!ref"];
          if (!ref) { resolve({ headers: [], rows: [], rawRows: [] }); return; }
          const range = window.XLSX.utils.decode_range(ref);
          const headers = [];
          for (let c = range.s.c; c <= range.e.c; c++) {
            const addr = window.XLSX.utils.encode_cell({ r: range.s.r, c });
            const hVal = readCellAsSafeString(sheet[addr]);
            headers.push(hVal || `Kolom ${c + 1}`);
          }
          const rows = [];
          const rawRows = [];
          for (let r = range.s.r + 1; r <= range.e.r; r++) {
            const rowStr = [];
            const rowRaw = [];
            let hasAny = false;
            for (let c = range.s.c; c <= range.e.c; c++) {
              const addr = window.XLSX.utils.encode_cell({ r, c });
              const cell = sheet[addr];
              const str = readCellAsSafeString(cell);
              if (str !== "") hasAny = true;
              rowStr.push(str);
              rowRaw.push(cell ? cell.v : null);
            }
            if (hasAny) {
              rows.push(rowStr);
              rawRows.push(rowRaw);
            }
          }
          resolve({ headers, rows, rawRows });
        } catch (err) {
          reject(err);
        }
      };
      reader.readAsArrayBuffer(file);
    });
  }

  /** Parse tanggal sesuai pilihan format admin -> ISO UTC+7 (WIB) */
  function parseImportedTimestamp(strVal, rawVal, mode) {
    if (!strVal && (rawVal === null || rawVal === undefined || rawVal === "")) return null;
    // Serial Date Excel (angka hari sejak 1899-12-30)
    if (mode === "excel" || (typeof rawVal === "number" && rawVal > 20000 && rawVal < 90000)) {
      const serial = typeof rawVal === "number" ? rawVal : Number(String(strVal).replace(",", "."));
      if (Number.isFinite(serial) && serial > 20000) {
        const utcMs = Math.round((serial - 25569) * 86400 * 1000);
        // Perlakukan komponen jam Excel sebagai waktu lokal WIB
        const d = new Date(utcMs);
        const y = d.getUTCFullYear();
        const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
        const da = String(d.getUTCDate()).padStart(2, "0");
        const hh = String(d.getUTCHours()).padStart(2, "0");
        const mi = String(d.getUTCMinutes()).padStart(2, "0");
        const ss = String(d.getUTCSeconds()).padStart(2, "0");
        return `${y}-${mo}-${da}T${hh}:${mi}:${ss}+07:00`;
      }
    }

    const s = String(strVal || "").trim();
    if (!s) return null;
    const match = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
    if (match) {
      let p1 = Number(match[1]);
      let p2 = Number(match[2]);
      let y = Number(match[3]);
      if (y < 100) y += 2000;
      const hh = String(Number(match[4] || 0)).padStart(2, "0");
      const mi = String(Number(match[5] || 0)).padStart(2, "0");
      const ss = String(Number(match[6] || 0)).padStart(2, "0");
      let day = p1;
      let month = p2;
      if (mode === "MDY") { month = p1; day = p2; }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${hh}:${mi}:${ss}+07:00`;
      }
    }
    // ISO YYYY-MM-DD fallback
    const isoMatch = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (isoMatch) {
      const y = isoMatch[1];
      const mo = String(Number(isoMatch[2])).padStart(2, "0");
      const da = String(Number(isoMatch[3])).padStart(2, "0");
      const hh = String(Number(isoMatch[4] || 0)).padStart(2, "0");
      const mi = String(Number(isoMatch[5] || 0)).padStart(2, "0");
      const ss = String(Number(isoMatch[6] || 0)).padStart(2, "0");
      return `${y}-${mo}-${da}T${hh}:${mi}:${ss}+07:00`;
    }
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    return null;
  }

  /** Unduh Template Excel Import Peserta */
  function downloadAttendanceTemplate() {
    if (!window.XLSX) return;
    const headers = [
      "Timestamp", "Nama Lengkap", "Status Kepegawaian", "NIP",
      "Pangkat/Golongan", "Jabatan", "Unit Kerja", "Email", "No. WhatsApp", "Nomor Sertifikat"
    ];
    const sample = [
      "20/12/2026 09:30:15", "Contoh Peserta ASN, S.Kom.", "PNS", "198910222022031001",
      "Penata Muda (III/a)", "Pranata Komputer", "Dinas Contoh Kab. Contoh",
      "contoh@instansi.go.id", "081234567890", ""
    ];
    const ws = window.XLSX.utils.aoa_to_sheet([headers, sample]);
    // Paksa kolom NIP & WA sebagai text string ('@') agar nol & 18 digit aman
    ["D2", "I2"].forEach((addr) => { if (ws[addr]) { ws[addr].t = "s"; ws[addr].z = "@"; } });
    ws["!cols"] = headers.map(() => ({ wch: 24 }));
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Template_Peserta");
    window.XLSX.writeFile(wb, "Template_Import_Peserta_Webinar.xlsx");
  }

  /** Export Rekap Absensi (XLSX / CSV) — NIP & WA dipaksa teks murni */
  function exportAttendances(rows, webinarTitle = "Semua_Webinar", format = "xlsx") {
    if (!window.XLSX) return;
    const { formatWIB, sanitizeFilename } = window.SupabaseApp;
    const headers = [
      "No", "Timestamp (WIB)", "Webinar", "Nama Lengkap", "Status Kepegawaian",
      "NIP", "Pangkat/Golongan", "Jabatan", "Unit Kerja", "Email",
      "No. WhatsApp", "Nomor Sertifikat", "Sumber", "QR Token"
    ];
    const aoa = [headers];
    rows.forEach((r, idx) => {
      aoa.push([
        idx + 1,
        formatWIB(r.submitted_at),
        r.webinars?.title || r.webinar_title || webinarTitle,
        r.full_name || "",
        r.employment_status || "",
        r.nip ? String(r.nip) : "",
        r.rank_grade || "",
        r.position || "",
        r.work_unit || "",
        r.email || "",
        r.whatsapp ? String(r.whatsapp) : "",
        r.certificate_number || "",
        r.source || "form",
        r.qr_token || ""
      ]);
    });
    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    // Pastikan kolom NIP (index 5) & WA (index 10) bertipe string murni
    for (let R = 1; R <= rows.length; R++) {
      [5, 10].forEach((C) => {
        const addr = window.XLSX.utils.encode_cell({ r: R, c: C });
        if (ws[addr]) { ws[addr].t = "s"; ws[addr].z = "@"; }
      });
    }
    ws["!cols"] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Rekap_Absensi");
    const fname = `Rekap_Absensi_${sanitizeFilename(webinarTitle, "Webinar")}.${format}`;
    if (format === "csv") {
      const csv = window.XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fname; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      window.XLSX.writeFile(wb, fname);
    }
  }

  /** Export Rekap Survei Kepuasan terpisah (XLSX / CSV) */
  function exportSurveyResponses(rows, webinarTitle = "Webinar", format = "xlsx") {
    if (!window.XLSX) return;
    const { formatWIB, sanitizeFilename } = window.SupabaseApp;
    const qCols = [];
    const seen = new Set();
    rows.forEach((r) => {
      (Array.isArray(r.answers_json) ? r.answers_json : []).forEach((a) => {
        if (!seen.has(a.question_text)) {
          seen.add(a.question_text);
          qCols.push(a.question_text);
        }
      });
    });
    const headers = ["No", "Timestamp (WIB)", "ID Presensi", "Identitas Opsional", "Rating Keseluruhan", ...qCols];
    const aoa = [headers];
    rows.forEach((r, idx) => {
      const map = {};
      (Array.isArray(r.answers_json) ? r.answers_json : []).forEach((a) => { map[a.question_text] = a.answer ?? ""; });
      aoa.push([
        idx + 1,
        formatWIB(r.submitted_at),
        r.attendance_id || "Anonim",
        r.respondent_identifier || "",
        r.overall_rating ?? "",
        ...qCols.map((q) => map[q] ?? "")
      ]);
    });
    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = headers.map((h) => ({ wch: Math.min(42, Math.max(16, h.length + 2)) }));
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Rekap_Survei");
    const fname = `Rekap_Survei_${sanitizeFilename(webinarTitle, "Webinar")}.${format}`;
    if (format === "csv") {
      const csv = window.XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fname; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      window.XLSX.writeFile(wb, fname);
    }
  }

  /** Modal Import Excel Peserta (Column Mapper + Chunk 200 + Riwayat Undo Batch) */
  async function openImportModal(webinars, defaultWebinarId, onDone) {
    const { client, escapeHtml, showToast, humanizeError, formatWIB } = window.SupabaseApp;
    const existing = document.getElementById("excel-import-modal");
    if (existing) existing.remove();

    let parsedData = null;
    let currentFileName = "";
    let mappings = [];

    const modal = document.createElement("div");
    modal.id = "excel-import-modal";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-panel max-w-5xl !max-h-[94vh]">
        <div class="flex items-center justify-between px-5 py-4 border-b border-[#E9E6F7]">
          <div>
            <h3 class="text-lg font-bold text-[#1E1B2E]">Import Data Peserta (Excel / CSV)</h3>
            <p class="text-xs text-[#6B7280]">Bebas duplikat, proteksi string NIP/WA, chunk 200 baris, dan riwayat Undo Batch.</p>
          </div>
          <button type="button" data-close class="w-9 h-9 rounded-full bg-[#F7F6FC] font-bold text-lg text-[#4B5563]">×</button>
        </div>

        <div class="p-5 overflow-y-auto flex-1 space-y-5 bg-[#FAF9FE]">
          <div class="bg-white rounded-2xl border border-[#E9E6F7] p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <label class="block text-xs">
              <span class="font-bold text-[#374151]">Webinar Tujuan</span>
              <select id="imp-webinar" class="form-input mt-1 !py-2 !text-xs">
                ${webinars.map((w) => `<option value="${w.id}" ${String(w.id) === String(defaultWebinarId) ? "selected" : ""}>${escapeHtml(w.title)}</option>`).join("")}
              </select>
            </label>
            <label class="block text-xs">
              <span class="font-bold text-[#374151]">Format Tanggal Import</span>
              <select id="imp-date-fmt" class="form-input mt-1 !py-2 !text-xs">
                <option value="DMY">DD/MM/YYYY HH:mm:ss (Indonesia / Google Form)</option>
                <option value="MDY">MM/DD/YYYY HH:mm:ss (US)</option>
                <option value="excel">Excel Serial Date</option>
              </select>
            </label>
            <div class="flex items-center gap-2">
              <button type="button" id="imp-dl-tpl" class="btn-pill-soft px-3.5 py-2 text-xs whitespace-nowrap">Unduh Template .xlsx</button>
            </div>
            <div class="md:col-span-3">
              <label class="block text-xs font-bold text-[#374151] mb-1.5">Unggah File (.xlsx / .xls / .csv)</label>
              <input id="imp-file" type="file" accept=".xlsx,.xls,.csv" class="block w-full text-xs text-[#4B5563] file:mr-3 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-[#6153CE] file:text-white hover:file:bg-[#4F42B8] cursor-pointer" />
            </div>
          </div>

          <div id="imp-mapper-section" class="hidden bg-white rounded-2xl border border-[#E9E6F7] p-4 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h4 class="text-sm font-bold text-[#1E1B2E]">Pemetaan Kolom (<span id="imp-row-count">0</span> baris terdeteksi)</h4>
              <button type="button" id="imp-start-btn" class="btn-pill-primary px-5 py-2 text-xs">Mulai Import Data</button>
            </div>
            <div id="imp-progress-wrap" class="hidden space-y-1.5">
              <div class="flex justify-between text-xs font-semibold text-[#4F42B8]">
                <span id="imp-progress-text">Mengimpor...</span>
                <span id="imp-progress-pct">0%</span>
              </div>
              <div class="w-full h-2.5 bg-[#EEECFC] rounded-full overflow-hidden">
                <div id="imp-progress-bar" class="h-full bg-[#6153CE] transition-all" style="width:0%"></div>
              </div>
            </div>
            <div class="table-scroll-wrap">
              <table class="data-table !min-w-[600px]">
                <thead><tr><th>Kolom File Excel</th><th>Petakan ke Field Aplikasi</th><th>Contoh Baris 1–3</th></tr></thead>
                <tbody id="imp-mapper-tbody"></tbody>
              </table>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-[#E9E6F7] p-4 space-y-3">
            <h4 class="text-sm font-bold text-[#1E1B2E]">Riwayat Batch Import &amp; Undo</h4>
            <div id="imp-batches-wrap" class="text-xs text-[#6B7280]">Memuat riwayat...</div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));

    modal.querySelector("#imp-dl-tpl").addEventListener("click", downloadAttendanceTemplate);

    async function loadBatches() {
      const wrap = modal.querySelector("#imp-batches-wrap");
      const { data, error } = await client
        .from("import_batches")
        .select("id, file_name, total_rows, imported_by, created_at, webinars(title)")
        .order("created_at", { ascending: false })
        .limit(15);
      if (error) { wrap.innerHTML = `<p class="text-rose-600">${escapeHtml(humanizeError(error))}</p>`; return; }
      if (!data || data.length === 0) {
        wrap.innerHTML = `<p class="py-3 text-[#6B7280]">Belum ada riwayat batch import.</p>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-scroll-wrap">
          <table class="data-table !min-w-[560px]">
            <thead><tr><th>Waktu (WIB)</th><th>File</th><th>Webinar</th><th>Jumlah Baris</th><th>Aksi</th></tr></thead>
            <tbody>
              ${data.map((b) => `
                <tr>
                  <td class="whitespace-nowrap">${escapeHtml(formatWIB(b.created_at))}</td>
                  <td class="font-semibold text-[#1E1B2E]">${escapeHtml(b.file_name)}</td>
                  <td>${escapeHtml(b.webinars?.title || "-")}</td>
                  <td class="font-bold">${b.total_rows}</td>
                  <td>
                    <button type="button" data-undo-batch="${b.id}" data-file="${escapeHtml(b.file_name)}" data-rows="${b.total_rows}" class="px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-600 hover:bg-rose-100">
                      Batalkan / Undo Batch
                    </button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
      wrap.querySelectorAll("[data-undo-batch]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const fname = btn.dataset.file;
          const cnt = btn.dataset.rows;
          if (!confirm(`Hapus permanen seluruh ${cnt} baris hasil import "${fname}"?`)) return;
          btn.disabled = true;
          btn.textContent = "Menghapus...";
          const { error: dErr } = await client.from("import_batches").delete().eq("id", btn.dataset.undoBatch);
          if (dErr) { showToast(humanizeError(dErr), "error"); btn.disabled = false; btn.textContent = "Batalkan / Undo Batch"; return; }
          showToast(`Batch "${fname}" berhasil dibatalkan.`, "success");
          loadBatches();
          if (typeof onDone === "function") onDone();
        });
      });
    }

    modal.querySelector("#imp-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        currentFileName = file.name;
        parsedData = await parseSpreadsheetFile(file);
        if (!parsedData.headers.length || !parsedData.rows.length) {
          showToast("File kosong atau tidak memiliki baris data.", "warning");
          return;
        }
        mappings = parsedData.headers.map((h) => autoGuessField(h));
        modal.querySelector("#imp-row-count").textContent = parsedData.rows.length;
        modal.querySelector("#imp-mapper-section").classList.remove("hidden");
        const tbody = modal.querySelector("#imp-mapper-tbody");
        tbody.innerHTML = parsedData.headers.map((h, ci) => {
          const samples = parsedData.rows.slice(0, 3).map((r) => escapeHtml(r[ci] || "")).filter(Boolean).join(" | ");
          return `
            <tr>
              <td class="font-semibold text-[#1E1B2E]">${escapeHtml(h)}</td>
              <td>
                <select data-map-col="${ci}" class="form-input !py-1.5 !text-xs">
                  ${TARGET_FIELDS.map((tf) => `<option value="${tf.key}" ${mappings[ci] === tf.key ? "selected" : ""}>${escapeHtml(tf.label)}</option>`).join("")}
                </select>
              </td>
              <td class="text-xs text-[#6B7280] max-w-xs truncate" title="${samples}">${samples || "-"}</td>
            </tr>
          `;
        }).join("");
        tbody.querySelectorAll("[data-map-col]").forEach((sel) => {
          sel.addEventListener("change", () => { mappings[Number(sel.dataset.mapCol)] = sel.value; });
        });
      } catch (err) {
        showToast(humanizeError(err), "error");
      }
    });

    modal.querySelector("#imp-start-btn").addEventListener("click", async () => {
      if (!parsedData || !parsedData.rows.length) return;
      const webinarId = Number(modal.querySelector("#imp-webinar").value);
      if (!webinarId) { showToast("Pilih webinar tujuan.", "warning"); return; }
      if (!mappings.includes("full_name")) {
        showToast("Wajib memetakan minimal satu kolom ke 'Nama Lengkap'.", "warning");
        return;
      }

      const dateMode = modal.querySelector("#imp-date-fmt").value;
      const formattedRows = parsedData.rows.map((rowStr, rIdx) => {
        const obj = {};
        mappings.forEach((fieldKey, ci) => {
          if (!fieldKey) return;
          if (fieldKey === "submitted_at") {
            const iso = parseImportedTimestamp(rowStr[ci], parsedData.rawRows[rIdx]?.[ci], dateMode);
            if (iso) obj.submitted_at = iso;
          } else {
            obj[fieldKey] = rowStr[ci] || "";
          }
        });
        return obj;
      }).filter((o) => String(o.full_name || "").trim() !== "");

      if (!formattedRows.length) { showToast("Tidak ada baris valid dengan Nama Lengkap.", "warning"); return; }

      const startBtn = modal.querySelector("#imp-start-btn");
      const pWrap = modal.querySelector("#imp-progress-wrap");
      const pBar = modal.querySelector("#imp-progress-bar");
      const pTxt = modal.querySelector("#imp-progress-text");
      const pPct = modal.querySelector("#imp-progress-pct");

      startBtn.disabled = true;
      pWrap.classList.remove("hidden");

      try {
        const { data: sess } = await client.auth.getSession();
        const adminEmail = sess?.session?.user?.email || "admin";
        const { data: batch, error: bErr } = await client
          .from("import_batches")
          .insert({ webinar_id: webinarId, file_name: currentFileName, total_rows: 0, imported_by: adminEmail })
          .select("id")
          .single();
        if (bErr) throw bErr;

        const chunkSize = 200;
        let insertedTotal = 0;
        for (let i = 0; i < formattedRows.length; i += chunkSize) {
          const chunk = formattedRows.slice(i, i + chunkSize);
          pTxt.textContent = `Mengimpor baris ${i + 1}–${Math.min(i + chunkSize, formattedRows.length)} dari ${formattedRows.length}...`;
          const { data: res, error: cErr } = await client.rpc("bulk_import_attendances", {
            p_webinar_id: webinarId,
            p_batch_id: batch.id,
            p_rows: chunk
          });
          if (cErr) throw cErr;
          if (res && !res.success) throw new Error(res.error || "Gagal menyimpan chunk.");
          insertedTotal += Number(res?.inserted || chunk.length);
          const pct = Math.round(((i + chunk.length) / formattedRows.length) * 100);
          pBar.style.width = `${pct}%`;
          pPct.textContent = `${pct}%`;
        }

        showToast(`Import selesai! ${insertedTotal} baris berhasil dimasukkan.`, "success", 5000);
        parsedData = null;
        modal.querySelector("#imp-mapper-section").classList.add("hidden");
        modal.querySelector("#imp-file").value = "";
        await loadBatches();
        if (typeof onDone === "function") onDone();
      } catch (err) {
        showToast(humanizeError(err), "error");
      } finally {
        startBtn.disabled = false;
      }
    });

    loadBatches();
  }

  window.ExcelHandler = {
    parseSpreadsheetFile,
    downloadAttendanceTemplate,
    exportAttendances,
    exportSurveyResponses,
    openImportModal
  };
})(window);
