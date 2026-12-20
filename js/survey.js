/**
 * MODUL SURVEI KEPUASAN (MODAL PUBLIK, BUILDER ADMIN, & GRAFIK CHART.JS)
 */
(function (window) {
  let surveyCharts = [];

  function destroyCharts() {
    surveyCharts.forEach((c) => { try { c.destroy(); } catch (_) {} });
    surveyCharts = [];
  }

  /** Modal Survei Kepuasan Publik */
  async function openPublicSurveyModal({ webinar, attendanceId = null, prefillIdentifier = "", onCompleted = null, allowSkipToCert = false, onSkip = null }) {
    const { client, escapeHtml, showToast, humanizeError } = window.SupabaseApp;
    const existing = document.getElementById("public-survey-modal");
    if (existing) existing.remove();

    const modal = document.createElement("div");
    modal.id = "public-survey-modal";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-panel max-w-2xl">
        <div class="flex items-center justify-between px-5 py-4 border-b border-[#E9E6F7]">
          <div>
            <h3 class="text-lg font-bold text-[#1E1B2E]">Survei Kepuasan Penyelenggaraan</h3>
            <p class="text-xs text-[#6B7280] mt-0.5">${escapeHtml(webinar.title)}</p>
          </div>
          <button type="button" data-close class="w-9 h-9 rounded-full bg-[#F7F6FC] hover:bg-[#EEECFC] text-[#4B5563] font-bold text-lg">×</button>
        </div>
        <form id="public-survey-form" class="p-5 overflow-y-auto flex-1 space-y-5">
          <div id="ps-loader" class="py-10 flex flex-col items-center gap-2 text-sm text-[#6B7280]">
            <span class="spinner-indigo"></span><span>Memuat pertanyaan survei...</span>
          </div>
          <div id="ps-body" class="hidden space-y-5"></div>
        </form>
        <div class="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-t border-[#E9E6F7] bg-[#FAF9FE]">
          ${allowSkipToCert ? `<button type="button" id="ps-skip-btn" class="text-xs sm:text-sm font-semibold text-[#6153CE] hover:underline">Lewati &amp; Lihat/Unduh Sertifikat</button>` : `<span class="text-xs text-[#6B7280]">Survei bersifat opsional &amp; membantu evaluasi panitia.</span>`}
          <div class="flex items-center gap-2 ml-auto">
            <button type="button" data-close class="btn-pill-soft px-4 py-2 text-sm">Tutup</button>
            <button type="submit" form="public-survey-form" id="ps-submit-btn" class="btn-pill-primary px-5 py-2 text-sm">Kirim Survei</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));
    const skipBtn = modal.querySelector("#ps-skip-btn");
    if (skipBtn) {
      skipBtn.addEventListener("click", () => {
        close();
        if (typeof onSkip === "function") onSkip();
      });
    }

    const bodyEl = modal.querySelector("#ps-body");
    const loaderEl = modal.querySelector("#ps-loader");
    let questions = [];

    try {
      const { data, error } = await client.rpc("get_active_survey_questions", { p_webinar_id: webinar.id });
      if (error) throw error;
      questions = data || [];
    } catch (err) {
      loaderEl.innerHTML = `<p class="text-rose-600 text-sm">${escapeHtml(humanizeError(err))}</p>`;
      return;
    }

    loaderEl.classList.add("hidden");
    bodyEl.classList.remove("hidden");

    const ratingValues = {};
    let html = `
      <div class="bg-[#F7F6FC] border border-[#E9E6F7] rounded-2xl p-4 space-y-3">
        ${attendanceId ? `
          <label class="flex items-start gap-2.5 text-xs text-[#374151] cursor-pointer">
            <input type="checkbox" id="ps-anon-toggle" class="mt-0.5 accent-[#6153CE]" />
            <span>Kirim survei secara <strong>anonim</strong> (jangan tautkan ke baris presensi saya).</span>
          </label>
        ` : `
          <label class="block text-xs">
            <span class="font-semibold text-[#374151]">NIP / Email (Opsional — boleh dikosongkan)</span>
            <input type="text" id="ps-identifier" value="${escapeHtml(prefillIdentifier)}" placeholder="Contoh: 1989... atau nama@email.com" class="form-input mt-1 !py-2 !text-sm" />
          </label>
        `}
      </div>
    `;

    if (questions.length === 0) {
      html += `
        <div class="border border-[#E9E6F7] rounded-2xl p-4">
          <label class="block text-sm font-bold text-[#1E1B2E] mb-2">Penilaian Umum Webinar (1–5 Bintang) <span class="text-rose-500">*</span></label>
          <div class="flex items-center gap-2" data-rating-group="overall"></div>
        </div>
      `;
    } else {
      questions.forEach((q, idx) => {
        const req = q.is_required ? '<span class="text-rose-500">*</span>' : "";
        if (q.question_type === "rating") {
          html += `
            <div class="border border-[#E9E6F7] rounded-2xl p-4 bg-white">
              <p class="text-sm font-bold text-[#1E1B2E] mb-2">${idx + 1}. ${escapeHtml(q.question_text)} ${req}</p>
              <div class="flex items-center gap-2" data-rating-group="${q.id}"></div>
              <p class="text-xs text-[#6B7280] mt-1.5" data-rating-label="${q.id}">Pilih 1 (Sangat Kurang) sampai 5 (Sangat Baik)</p>
            </div>
          `;
        } else if (q.question_type === "choice") {
          const opts = Array.isArray(q.options_json) ? q.options_json : [];
          html += `
            <div class="border border-[#E9E6F7] rounded-2xl p-4 bg-white">
              <p class="text-sm font-bold text-[#1E1B2E] mb-2.5">${idx + 1}. ${escapeHtml(q.question_text)} ${req}</p>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                ${opts.map((opt, oi) => `
                  <label class="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#ECEAF5] hover:border-[#6153CE] cursor-pointer text-sm">
                    <input type="radio" name="sq_${q.id}" value="${escapeHtml(opt)}" ${q.is_required && oi === 0 ? "required" : ""} class="accent-[#6153CE]" />
                    <span>${escapeHtml(opt)}</span>
                  </label>
                `).join("")}
              </div>
            </div>
          `;
        } else {
          html += `
            <div class="border border-[#E9E6F7] rounded-2xl p-4 bg-white">
              <label class="block text-sm font-bold text-[#1E1B2E] mb-2">${idx + 1}. ${escapeHtml(q.question_text)} ${req}</label>
              <textarea name="sq_${q.id}" rows="3" ${q.is_required ? "required" : ""} placeholder="Tuliskan masukan Anda di sini..." class="form-input text-sm"></textarea>
            </div>
          `;
        }
      });
    }

    bodyEl.innerHTML = html;

    // Render bintang interaktif untuk semua group rating
    const labels = ["", "1 — Sangat Kurang", "2 — Kurang", "3 — Cukup", "4 — Baik", "5 — Sangat Baik"];
    bodyEl.querySelectorAll("[data-rating-group]").forEach((grp) => {
      const key = grp.dataset.ratingGroup;
      ratingValues[key] = 0;
      const paint = (val) => {
        grp.querySelectorAll("button").forEach((btn, i) => {
          btn.className = `p-1 transition-transform hover:scale-110 ${i < val ? "text-[#F1BA29]" : "text-[#DCD8EB]"}`;
        });
        const lbl = bodyEl.querySelector(`[data-rating-label="${key}"]`);
        if (lbl) lbl.textContent = val > 0 ? labels[val] : "Pilih 1 (Sangat Kurang) sampai 5 (Sangat Baik)";
      };
      for (let s = 1; s <= 5; s++) {
        const b = document.createElement("button");
        b.type = "button";
        b.innerHTML = `<svg class="w-8 h-8" viewBox="0 0 20 20" fill="currentColor"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>`;
        b.addEventListener("click", () => { ratingValues[key] = s; paint(s); });
        grp.appendChild(b);
      }
      paint(0);
    });

    modal.querySelector("#public-survey-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const answers = [];
      let ratingSum = 0;
      let ratingCount = 0;

      if (questions.length === 0) {
        const r = ratingValues["overall"] || 0;
        if (!r) { showToast("Silakan pilih rating 1–5 bintang.", "warning"); return; }
        ratingSum = r;
        ratingCount = 1;
        answers.push({ question_id: null, question_text: "Penilaian Umum Webinar", type: "rating", answer: r });
      } else {
        for (const q of questions) {
          if (q.question_type === "rating") {
            const val = ratingValues[String(q.id)] || 0;
            if (q.is_required && !val) {
              showToast(`Pertanyaan "${q.question_text}" wajib diberi rating.`, "warning");
              return;
            }
            if (val > 0) { ratingSum += val; ratingCount++; }
            answers.push({ question_id: q.id, question_text: q.question_text, type: "rating", answer: val || null });
          } else if (q.question_type === "choice") {
            const checked = bodyEl.querySelector(`input[name="sq_${q.id}"]:checked`);
            const val = checked ? checked.value : "";
            if (q.is_required && !val) {
              showToast(`Pertanyaan "${q.question_text}" wajib dipilih.`, "warning");
              return;
            }
            answers.push({ question_id: q.id, question_text: q.question_text, type: "choice", answer: val });
          } else {
            const ta = bodyEl.querySelector(`textarea[name="sq_${q.id}"]`);
            const val = ta ? ta.value.trim() : "";
            if (q.is_required && !val) {
              showToast(`Pertanyaan "${q.question_text}" wajib diisi.`, "warning");
              return;
            }
            answers.push({ question_id: q.id, question_text: q.question_text, type: "text", answer: val });
          }
        }
      }

      const overallRating = ratingCount > 0 ? Math.round(ratingSum / ratingCount) : null;
      const anonToggle = bodyEl.querySelector("#ps-anon-toggle");
      const linkedAttendance = attendanceId && !(anonToggle && anonToggle.checked) ? attendanceId : null;
      const identInput = bodyEl.querySelector("#ps-identifier");
      const identifier = identInput ? identInput.value.trim() : null;

      const submitBtn = modal.querySelector("#ps-submit-btn");
      submitBtn.disabled = true;
      submitBtn.textContent = "Mengirim...";
      try {
        const { data, error } = await client.rpc("submit_survey", {
          p_webinar_id: webinar.id,
          p_attendance_id: linkedAttendance,
          p_respondent_identifier: identifier || null,
          p_overall_rating: overallRating,
          p_answers_json: answers
        });
        if (error) throw error;
        if (!data || !data.success) throw new Error((data && data.error) || "Gagal menyimpan survei.");
        showToast("Terima kasih! Jawaban survei kepuasan Anda telah tercatat.", "success");
        close();
        if (typeof onCompleted === "function") onCompleted(data);
      } catch (err) {
        showToast(humanizeError(err), "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Kirim Survei";
      }
    });
  }

  /** Render builder & analitik survei di Panel Admin */
  async function renderAdminSurveySection(container, webinars) {
    const { client, escapeHtml, showToast, humanizeError, formatWIB } = window.SupabaseApp;
    let selectedScope = "global"; // "global" atau webinar_id string
    let selectedAnalyticsWebinarId = webinars[0] ? String(webinars[0].id) : "";

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-extrabold text-[#1E1B2E]">Survei Kepuasan &amp; Grafik</h2>
            <p class="text-xs text-[#6B7280]">Kelola template pertanyaan global maupun per webinar serta lihat analitik respon.</p>
          </div>
        </div>

        <!-- Builder Pertanyaan -->
        <div class="bg-white rounded-2xl border border-[#E9E6F7] p-5 shadow-sm space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <label class="text-xs font-bold text-[#374151]">Kelola Pertanyaan:</label>
              <select id="sv-scope-select" class="form-input !w-auto !py-1.5 !text-xs font-semibold">
                <option value="global">Template Global (Default Webinar Baru)</option>
                ${webinars.map((w) => `<option value="${w.id}">${escapeHtml(w.title)}</option>`).join("")}
              </select>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="sv-copy-global-btn" class="hidden btn-pill-soft px-3.5 py-2 text-xs">Salin dari Template Global</button>
              <button type="button" id="sv-add-q-btn" class="btn-pill-primary px-4 py-2 text-xs">+ Tambah Pertanyaan</button>
            </div>
          </div>
          <div id="sv-questions-list" class="space-y-2.5"></div>
        </div>

        <!-- Analitik Grafik & Export -->
        <div class="bg-white rounded-2xl border border-[#E9E6F7] p-5 shadow-sm space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-base font-bold text-[#1E1B2E]">Analitik &amp; Rekap Respon</h3>
              <select id="sv-analytics-webinar" class="form-input !w-auto !py-1.5 !text-xs font-semibold">
                ${webinars.length ? webinars.map((w) => `<option value="${w.id}">${escapeHtml(w.title)}</option>`).join("") : `<option value="">Belum ada webinar</option>`}
              </select>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" id="sv-export-xlsx" class="btn-pill-soft px-3.5 py-2 text-xs">Export Excel (.xlsx)</button>
              <button type="button" id="sv-export-csv" class="btn-pill-soft px-3.5 py-2 text-xs">Export CSV</button>
            </div>
          </div>
          <div id="sv-analytics-summary" class="grid grid-cols-1 md:grid-cols-3 gap-3"></div>
          <div id="sv-charts-grid" class="grid grid-cols-1 lg:grid-cols-2 gap-4"></div>
          <div id="sv-text-feedback" class="space-y-2"></div>
        </div>
      </div>
    `;

    const scopeSel = container.querySelector("#sv-scope-select");
    const copyBtn = container.querySelector("#sv-copy-global-btn");
    const listEl = container.querySelector("#sv-questions-list");
    const analyticsSel = container.querySelector("#sv-analytics-webinar");

    async function loadQuestions() {
      copyBtn.classList.toggle("hidden", selectedScope === "global");
      listEl.innerHTML = `<div class="text-xs text-[#6B7280] py-4">Memuat pertanyaan...</div>`;
      let q = client.from("survey_questions").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true });
      q = selectedScope === "global" ? q.is("webinar_id", null) : q.eq("webinar_id", Number(selectedScope));
      const { data, error } = await q;
      if (error) { listEl.innerHTML = `<p class="text-xs text-rose-600">${escapeHtml(humanizeError(error))}</p>`; return; }
      if (!data || data.length === 0) {
        listEl.innerHTML = `<div class="text-center py-6 text-xs text-[#6B7280] bg-[#FAF9FE] rounded-xl border border-dashed border-[#DCD6F7]">${selectedScope === "global" ? "Belum ada pertanyaan template global." : "Belum ada pertanyaan khusus webinar ini (otomatis memakai Template Global di halaman publik). Klik 'Salin dari Template Global' atau tambah pertanyaan baru."}</div>`;
        return;
      }
      const typeLabel = { rating: "Rating 1–5", choice: "Pilihan Ganda", text: "Isian Teks" };
      listEl.innerHTML = data.map((row, idx) => `
        <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border ${row.is_active ? "bg-[#FAF9FE] border-[#E9E6F7]" : "bg-gray-50 border-gray-200 opacity-65"}">
          <div class="flex-1 min-w-[200px]">
            <div class="flex flex-wrap items-center gap-2 mb-1">
              <span class="status-pill status-published">${typeLabel[row.question_type] || row.question_type}</span>
              ${row.is_required ? `<span class="status-pill bg-rose-100 text-rose-700">Wajib</span>` : ""}
              ${!row.is_active ? `<span class="status-pill bg-gray-200 text-gray-600">Nonaktif</span>` : ""}
              <span class="text-[11px] text-[#6B7280]">Urutan: ${row.sort_order}</span>
            </div>
            <p class="text-sm font-semibold text-[#1E1B2E]">${idx + 1}. ${escapeHtml(row.question_text)}</p>
            ${row.question_type === "choice" && Array.isArray(row.options_json) ? `<p class="text-xs text-[#6B7280] mt-1">Opsi: ${row.options_json.map(escapeHtml).join(" · ")}</p>` : ""}
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" data-edit-q="${row.id}" class="btn-pill-soft px-3 py-1.5 text-xs">Edit</button>
            <button type="button" data-toggle-q="${row.id}" data-active="${row.is_active}" class="btn-pill-soft px-3 py-1.5 text-xs">${row.is_active ? "Nonaktifkan" : "Aktifkan"}</button>
            <button type="button" data-del-q="${row.id}" class="px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-600 hover:bg-rose-100">Hapus</button>
          </div>
        </div>
      `).join("");

      listEl.querySelectorAll("[data-edit-q]").forEach((b) => {
        b.addEventListener("click", () => {
          const item = data.find((d) => String(d.id) === b.dataset.editQ);
          if (item) openQuestionModal(item);
        });
      });
      listEl.querySelectorAll("[data-toggle-q]").forEach((b) => {
        b.addEventListener("click", async () => {
          const next = b.dataset.active !== "true";
          const { error: uErr } = await client.from("survey_questions").update({ is_active: next }).eq("id", Number(b.dataset.toggleQ));
          if (uErr) showToast(humanizeError(uErr), "error");
          else loadQuestions();
        });
      });
      listEl.querySelectorAll("[data-del-q]").forEach((b) => {
        b.addEventListener("click", async () => {
          if (!confirm("Hapus pertanyaan ini? (Snapshot jawaban lama tetap aman.)")) return;
          const { error: dErr } = await client.from("survey_questions").delete().eq("id", Number(b.dataset.delQ));
          if (dErr) showToast(humanizeError(dErr), "error");
          else { showToast("Pertanyaan dihapus.", "success"); loadQuestions(); }
        });
      });
    }

    function openQuestionModal(existingRow = null) {
      const m = document.createElement("div");
      m.className = "modal-backdrop";
      const optsText = existingRow && Array.isArray(existingRow.options_json) ? existingRow.options_json.join("\n") : "Sangat Baik\nBaik\nCukup\nPerlu Ditingkatkan";
      m.innerHTML = `
        <div class="modal-panel max-w-lg">
          <div class="flex items-center justify-between px-5 py-4 border-b border-[#E9E6F7]">
            <h4 class="font-bold text-[#1E1B2E]">${existingRow ? "Edit Pertanyaan Survei" : "Tambah Pertanyaan Survei"}</h4>
            <button type="button" data-close class="w-8 h-8 rounded-full bg-[#F7F6FC] font-bold">×</button>
          </div>
          <form id="sq-form" class="p-5 space-y-3.5 text-sm">
            <label class="block"><span class="text-xs font-bold text-[#374151]">Teks Pertanyaan</span>
              <textarea id="sqf-text" required rows="2" class="form-input mt-1">${escapeHtml(existingRow ? existingRow.question_text : "")}</textarea></label>
            <div class="grid grid-cols-2 gap-3">
              <label class="block"><span class="text-xs font-bold text-[#374151]">Tipe</span>
                <select id="sqf-type" class="form-input mt-1">
                  <option value="rating" ${existingRow?.question_type === "rating" ? "selected" : ""}>Rating Skala (1–5)</option>
                  <option value="choice" ${existingRow?.question_type === "choice" ? "selected" : ""}>Pilihan Ganda</option>
                  <option value="text" ${existingRow?.question_type === "text" ? "selected" : ""}>Isian Teks / Saran</option>
                </select></label>
              <label class="block"><span class="text-xs font-bold text-[#374151]">Urutan</span>
                <input id="sqf-order" type="number" value="${existingRow ? existingRow.sort_order : 1}" class="form-input mt-1" /></label>
            </div>
            <label id="sqf-opts-wrap" class="block ${existingRow?.question_type === "choice" ? "" : "hidden"}">
              <span class="text-xs font-bold text-[#374151]">Pilihan Jawaban (satu per baris)</span>
              <textarea id="sqf-opts" rows="4" class="form-input mt-1">${escapeHtml(optsText)}</textarea>
            </label>
            <label class="flex items-center gap-2 text-xs font-semibold text-[#374151] cursor-pointer">
              <input id="sqf-req" type="checkbox" ${existingRow?.is_required ? "checked" : ""} class="accent-[#6153CE]" />
              <span>Pertanyaan wajib diisi</span>
            </label>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" data-close class="btn-pill-soft px-4 py-2 text-xs">Batal</button>
              <button type="submit" class="btn-pill-primary px-5 py-2 text-xs">Simpan</button>
            </div>
          </form>
        </div>`;
      document.body.appendChild(m);
      m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => m.remove()));
      const typeSel = m.querySelector("#sqf-type");
      const optsWrap = m.querySelector("#sqf-opts-wrap");
      typeSel.addEventListener("change", () => optsWrap.classList.toggle("hidden", typeSel.value !== "choice"));

      m.querySelector("#sq-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const type = typeSel.value;
        const payload = {
          webinar_id: selectedScope === "global" ? null : Number(selectedScope),
          question_text: m.querySelector("#sqf-text").value.trim(),
          question_type: type,
          options_json: type === "choice"
            ? m.querySelector("#sqf-opts").value.split("\n").map((s) => s.trim()).filter(Boolean)
            : null,
          is_required: m.querySelector("#sqf-req").checked,
          sort_order: Number(m.querySelector("#sqf-order").value) || 0
        };
        const op = existingRow
          ? client.from("survey_questions").update(payload).eq("id", existingRow.id)
          : client.from("survey_questions").insert(payload);
        const { error } = await op;
        if (error) showToast(humanizeError(error), "error");
        else { showToast("Pertanyaan disimpan.", "success"); m.remove(); loadQuestions(); }
      });
    }

    async function fetchAllSurveyResponses(webinarId) {
      let rows = [];
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data, error } = await client
          .from("survey_responses")
          .select("*")
          .eq("webinar_id", Number(webinarId))
          .order("submitted_at", { ascending: false })
          .range(from, from + pageSize - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        rows = rows.concat(data);
        if (data.length < pageSize) break;
        from += pageSize;
      }
      return rows;
    }

    async function loadAnalytics() {
      destroyCharts();
      const summaryEl = container.querySelector("#sv-analytics-summary");
      const chartsEl = container.querySelector("#sv-charts-grid");
      const textEl = container.querySelector("#sv-text-feedback");
      if (!selectedAnalyticsWebinarId) {
        summaryEl.innerHTML = `<p class="text-xs text-[#6B7280] col-span-3">Belum ada webinar untuk dianalisis.</p>`;
        chartsEl.innerHTML = "";
        textEl.innerHTML = "";
        return;
      }

      try {
        const rows = await fetchAllSurveyResponses(selectedAnalyticsWebinarId);
        const rated = rows.filter((r) => r.overall_rating !== null);
        const avg = rated.length ? (rated.reduce((s, r) => s + Number(r.overall_rating), 0) / rated.length).toFixed(2) : "0.00";
        summaryEl.innerHTML = `
          <div class="rounded-xl bg-[#F7F6FC] p-3.5 border border-[#E9E6F7]">
            <div class="text-xs text-[#6B7280]">Total Responden</div>
            <div class="text-2xl font-extrabold text-[#1E1B2E] mt-1">${rows.length}</div>
          </div>
          <div class="rounded-xl bg-[#EEECFC] p-3.5 border border-[#DCD6F7]">
            <div class="text-xs text-[#4F42B8]">Rata-rata Rating</div>
            <div class="text-2xl font-extrabold text-[#4F42B8] mt-1">${avg} <span class="text-sm font-semibold text-[#F1BA29]">★</span></div>
          </div>
          <div class="rounded-xl bg-[#FFF6F0] p-3.5 border border-[#FAD8C7]">
            <div class="text-xs text-[#9A4E33]">Respon Anonim / Umum</div>
            <div class="text-2xl font-extrabold text-[#9A4E33] mt-1">${rows.filter((r) => !r.attendance_id).length}</div>
          </div>
        `;

        if (rows.length === 0) {
          chartsEl.innerHTML = `<div class="col-span-2 text-center text-xs text-[#6B7280] py-8 bg-[#FAF9FE] rounded-xl border border-dashed border-[#DCD6F7]">Belum ada respon survei untuk webinar ini.</div>`;
          textEl.innerHTML = "";
          return;
        }

        // Agregasi snapshot pertanyaan
        const qMap = new Map();
        rows.forEach((r) => {
          (Array.isArray(r.answers_json) ? r.answers_json : []).forEach((a) => {
            const key = `${a.type}::${a.question_text}`;
            if (!qMap.has(key)) qMap.set(key, { type: a.type, text: a.question_text, values: [] });
            if (a.answer !== null && a.answer !== undefined && String(a.answer).trim() !== "") {
              qMap.get(key).values.push({ val: a.answer, at: r.submitted_at, ident: r.respondent_identifier });
            }
          });
        });

        chartsEl.innerHTML = "";
        const textSections = [];
        let chartIdx = 0;

        qMap.forEach((qInfo) => {
          if (qInfo.type === "text") {
            textSections.push(qInfo);
            return;
          }
          const card = document.createElement("div");
          card.className = "rounded-2xl border border-[#E9E6F7] p-4 bg-[#FAF9FE]";
          const cid = `sv-chart-${chartIdx++}`;
          card.innerHTML = `
            <h4 class="text-xs font-bold text-[#1E1B2E] mb-3">${escapeHtml(qInfo.text)}</h4>
            <div class="relative h-56"><canvas id="${cid}"></canvas></div>
          `;
          chartsEl.appendChild(card);

          if (!window.Chart) return;
          const ctx = card.querySelector(`#${cid}`).getContext("2d");
          if (qInfo.type === "rating") {
            const counts = [0, 0, 0, 0, 0];
            qInfo.values.forEach((v) => {
              const n = Number(v.val);
              if (n >= 1 && n <= 5) counts[n - 1]++;
            });
            surveyCharts.push(new window.Chart(ctx, {
              type: "bar",
              data: {
                labels: ["1 ★", "2 ★", "3 ★", "4 ★", "5 ★"],
                datasets: [{ label: "Jumlah Respon", data: counts, backgroundColor: ["#E3695C", "#F29979", "#F1BA29", "#8577F0", "#6153CE"], borderRadius: 8 }]
              },
              options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
            }));
          } else if (qInfo.type === "choice") {
            const freq = {};
            qInfo.values.forEach((v) => { freq[v.val] = (freq[v.val] || 0) + 1; });
            surveyCharts.push(new window.Chart(ctx, {
              type: "doughnut",
              data: {
                labels: Object.keys(freq),
                datasets: [{ data: Object.values(freq), backgroundColor: ["#6153CE", "#8577F0", "#E3695C", "#F1BA29", "#34D399", "#60A5FA"] }]
              },
              options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
            }));
          }
        });

        textEl.innerHTML = textSections.map((ts) => `
          <div class="rounded-2xl border border-[#E9E6F7] overflow-hidden mt-3">
            <div class="px-4 py-2.5 bg-[#F4F2FC] text-xs font-bold text-[#1E1B2E]">${escapeHtml(ts.text)} (${ts.values.length} masukan)</div>
            <div class="max-h-60 overflow-y-auto divide-y divide-[#F0EDF8]">
              ${ts.values.length ? ts.values.map((v) => `
                <div class="px-4 py-2.5 text-xs text-[#374151] flex items-start justify-between gap-3">
                  <p class="flex-1">${escapeHtml(v.val)}</p>
                  <span class="text-[11px] text-[#6B7280] whitespace-nowrap">${escapeHtml(formatWIB(v.at))}</span>
                </div>
              `).join("") : `<div class="px-4 py-4 text-xs text-[#6B7280]">Belum ada masukan teks.</div>`}
            </div>
          </div>
        `).join("");
      } catch (err) {
        summaryEl.innerHTML = `<p class="text-xs text-rose-600 col-span-3">${escapeHtml(humanizeError(err))}</p>`;
      }
    }

    scopeSel.addEventListener("change", () => { selectedScope = scopeSel.value; loadQuestions(); });
    analyticsSel.addEventListener("change", () => { selectedAnalyticsWebinarId = analyticsSel.value; loadAnalytics(); });
    container.querySelector("#sv-add-q-btn").addEventListener("click", () => openQuestionModal(null));
    copyBtn.addEventListener("click", async () => {
      if (selectedScope === "global") return;
      const { data: globals, error } = await client.from("survey_questions").select("*").is("webinar_id", null).eq("is_active", true).order("sort_order", { ascending: true });
      if (error) { showToast(humanizeError(error), "error"); return; }
      if (!globals || globals.length === 0) { showToast("Template Global masih kosong.", "warning"); return; }
      const copies = globals.map((g) => ({
        webinar_id: Number(selectedScope),
        question_text: g.question_text,
        question_type: g.question_type,
        options_json: g.options_json,
        is_required: g.is_required,
        sort_order: g.sort_order,
        is_active: true
      }));
      const { error: iErr } = await client.from("survey_questions").insert(copies);
      if (iErr) showToast(humanizeError(iErr), "error");
      else { showToast(`${copies.length} pertanyaan global berhasil disalin.`, "success"); loadQuestions(); }
    });

    const handleExport = async (fmt) => {
      if (!selectedAnalyticsWebinarId) { showToast("Pilih webinar terlebih dahulu.", "warning"); return; }
      const wObj = webinars.find((w) => String(w.id) === selectedAnalyticsWebinarId);
      try {
        const rows = await fetchAllSurveyResponses(selectedAnalyticsWebinarId);
        window.ExcelHandler.exportSurveyResponses(rows, wObj ? wObj.title : "Webinar", fmt);
      } catch (err) {
        showToast(humanizeError(err), "error");
      }
    };
    container.querySelector("#sv-export-xlsx").addEventListener("click", () => handleExport("xlsx"));
    container.querySelector("#sv-export-csv").addEventListener("click", () => handleExport("csv"));

    await loadQuestions();
    await loadAnalytics();
  }

  window.SurveyModule = { openPublicSurveyModal, renderAdminSurveySection };
})(window);
