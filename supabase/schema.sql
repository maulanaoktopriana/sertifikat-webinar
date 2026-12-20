-- ============================================================================
-- SKEMA DATABASE SUPABASE - PORTAL WEBINAR & GENERATOR SERTIFIKAT OTOMATIS
-- Jalankan seluruh script ini di SQL Editor Dashboard Supabase Anda.
-- Zona waktu aplikasi: WIB (Asia/Jakarta / UTC+7)
-- ============================================================================

-- Aktifkan ekstensi UUID jika belum aktif
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABEL UTAMA
-- ----------------------------------------------------------------------------

-- 1.1 Pengaturan Umum Portal (1 baris tetap id = 1)
CREATE TABLE IF NOT EXISTS public.app_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  portal_title TEXT NOT NULL DEFAULT 'Portal Webinar & Sertifikat',
  portal_tagline TEXT DEFAULT 'Platform Webinar, Presensi Digital, dan Unduh Sertifikat Resmi',
  logo_url TEXT,
  secondary_logo_url TEXT,
  help_contact_text TEXT DEFAULT 'Jika mengalami kendala pencarian atau verifikasi sertifikat, silakan hubungi panitia pada jam kerja.',
  help_whatsapp TEXT,
  footer_text TEXT DEFAULT '© 2026 Portal Webinar & Sertifikat. Hak Cipta Dilindungi.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT
);

-- 1.2 Master Status Kepegawaian (soft delete via is_active)
CREATE TABLE IF NOT EXISTS public.master_employment_statuses (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  wajib_nip BOOLEAN NOT NULL DEFAULT FALSE,
  wajib_pangkat BOOLEAN NOT NULL DEFAULT FALSE,
  wajib_jabatan_unit BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.3 Master Pangkat / Golongan
CREATE TABLE IF NOT EXISTS public.master_ranks (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.4 Master Unit Kerja / Instansi
CREATE TABLE IF NOT EXISTS public.master_units (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.5 Webinars & Pengaturan Sertifikat
CREATE TABLE IF NOT EXISTS public.webinars (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  webinar_date DATE NOT NULL,
  short_description TEXT,
  cover_url TEXT,
  youtube_url TEXT,
  zoom_url TEXT,
  material_url TEXT,
  qna_url TEXT,
  vbg_url TEXT,
  attendance_start TIMESTAMPTZ,
  attendance_end TIMESTAMPTZ,
  attendance_override TEXT NOT NULL DEFAULT 'auto'
    CHECK (attendance_override IN ('auto', 'open', 'closed')),
  is_certificate_published BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  -- Pengaturan Sertifikat (A4 Landscape 297 x 210 mm)
  cert_bg_url TEXT,
  cert_layout JSONB NOT NULL DEFAULT '{}'::jsonb,
  cert_number_template TEXT NOT NULL DEFAULT '{{NO}}/WEB/{{BULAN_ROMAWI}}/{{TAHUN}}',
  cert_start_number INT NOT NULL DEFAULT 1 CHECK (cert_start_number >= 1),
  cert_last_number INT NOT NULL DEFAULT 0 CHECK (cert_last_number >= 0),
  cert_digits INT NOT NULL DEFAULT 3 CHECK (cert_digits BETWEEN 1 AND 8),
  enable_qr BOOLEAN NOT NULL DEFAULT TRUE,
  -- Audit
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT,
  updated_by TEXT
);

-- 1.6 Riwayat Batch Import Excel (untuk Undo Batch)
CREATE TABLE IF NOT EXISTS public.import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webinar_id BIGINT NOT NULL REFERENCES public.webinars(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  total_rows INT NOT NULL DEFAULT 0,
  imported_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.7 Absensi Peserta (bebas duplikat, kolom teks snapshot)
CREATE TABLE IF NOT EXISTS public.attendances (
  id BIGSERIAL PRIMARY KEY,
  webinar_id BIGINT NOT NULL REFERENCES public.webinars(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  nip TEXT,
  nip_normalized TEXT,
  employment_status TEXT,
  rank_grade TEXT,
  position TEXT,
  work_unit TEXT,
  email TEXT,
  email_normalized TEXT,
  whatsapp TEXT,
  certificate_number TEXT,
  qr_token UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  source TEXT NOT NULL DEFAULT 'form' CHECK (source IN ('form', 'import')),
  import_batch_id UUID REFERENCES public.import_batches(id) ON DELETE CASCADE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendances_webinar ON public.attendances(webinar_id);
CREATE INDEX IF NOT EXISTS idx_attendances_nip_norm ON public.attendances(nip_normalized) WHERE nip_normalized IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attendances_email_norm ON public.attendances(email_normalized) WHERE email_normalized IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attendances_qr_token ON public.attendances(qr_token);
CREATE INDEX IF NOT EXISTS idx_attendances_batch ON public.attendances(import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attendances_submitted ON public.attendances(submitted_at DESC);

-- 1.8 Template & Pertanyaan Survei Kepuasan (webinar_id NULL = Template Global)
CREATE TABLE IF NOT EXISTS public.survey_questions (
  id BIGSERIAL PRIMARY KEY,
  webinar_id BIGINT REFERENCES public.webinars(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  question_type TEXT NOT NULL CHECK (question_type IN ('rating', 'choice', 'text')),
  options_json JSONB,
  is_required BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_survey_questions_webinar ON public.survey_questions(webinar_id);

-- 1.9 Respon Survei (Snapshot Pertanyaan)
CREATE TABLE IF NOT EXISTS public.survey_responses (
  id BIGSERIAL PRIMARY KEY,
  webinar_id BIGINT NOT NULL REFERENCES public.webinars(id) ON DELETE CASCADE,
  attendance_id BIGINT REFERENCES public.attendances(id) ON DELETE SET NULL,
  respondent_identifier TEXT,
  overall_rating INT CHECK (overall_rating BETWEEN 1 AND 5),
  answers_json JSONB NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_survey_responses_webinar ON public.survey_responses(webinar_id);

-- ----------------------------------------------------------------------------
-- 2. TRIGGER UPDATED_AT OTOMATIS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_webinars_updated_at ON public.webinars;
CREATE TRIGGER trg_webinars_updated_at
  BEFORE UPDATE ON public.webinars
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON public.app_settings;
CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. FUNGSI HELPER FORMAT NOMOR SERTIFIKAT & NORMALISASI
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_nip(p_nip TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_nip IS NULL THEN NULL
    WHEN regexp_replace(p_nip, '[^0-9]', '', 'g') = '' THEN NULL
    WHEN regexp_replace(p_nip, '[^0-9]', '', 'g') ~ '^0+$' THEN NULL
    ELSE regexp_replace(p_nip, '[^0-9]', '', 'g')
  END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_email(p_email TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_email IS NULL THEN NULL
    WHEN LOWER(TRIM(p_email)) = '' THEN NULL
    WHEN LOWER(TRIM(p_email)) = '-' THEN NULL
    ELSE LOWER(TRIM(p_email))
  END;
$$;

CREATE OR REPLACE FUNCTION public.format_cert_number(
  p_template TEXT,
  p_seq INT,
  p_digits INT,
  p_date DATE
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_romans TEXT[] := ARRAY['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
  v_month INT := EXTRACT(MONTH FROM COALESCE(p_date, (NOW() AT TIME ZONE 'Asia/Jakarta')::date))::INT;
  v_year TEXT := TO_CHAR(COALESCE(p_date, (NOW() AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY');
  v_month_str TEXT := LPAD(v_month::TEXT, 2, '0');
  v_no_str TEXT := LPAD(p_seq::TEXT, GREATEST(COALESCE(p_digits, 3), 1), '0');
  v_result TEXT := COALESCE(NULLIF(TRIM(p_template), ''), '{{NO}}/WEB/{{BULAN_ROMAWI}}/{{TAHUN}}');
BEGIN
  v_result := REPLACE(v_result, '{{NO}}', v_no_str);
  v_result := REPLACE(v_result, '{{BULAN_ROMAWI}}', v_romans[v_month]);
  v_result := REPLACE(v_result, '{{BULAN}}', v_month_str);
  v_result := REPLACE(v_result, '{{TAHUN}}', v_year);
  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. AKTIVASI ROW LEVEL SECURITY (RLS) & POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_employment_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_ranks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webinars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_responses ENABLE ROW LEVEL SECURITY;

-- Hak dasar schema & table untuk anon dan authenticated
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Hapus policy lama jika re-run
DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'app_settings','master_employment_statuses','master_ranks','master_units',
    'webinars','import_batches','attendances','survey_questions','survey_responses'
  ]) LOOP
    EXECUTE format('DROP POLICY IF EXISTS "admin_full_access" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "anon_read_public" ON public.%I', t);
    -- Full access untuk authenticated (Administrator)
    EXECUTE format(
      'CREATE POLICY "admin_full_access" ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
      t
    );
  END LOOP;
END;
$$;

-- Policy baca publik terbatas (DILARANG SELECT attendances, import_batches, survey_responses)
CREATE POLICY "anon_read_public" ON public.app_settings
  FOR SELECT TO anon USING (id = 1);

CREATE POLICY "anon_read_public" ON public.master_employment_statuses
  FOR SELECT TO anon USING (is_active = TRUE);

CREATE POLICY "anon_read_public" ON public.master_ranks
  FOR SELECT TO anon USING (is_active = TRUE);

CREATE POLICY "anon_read_public" ON public.master_units
  FOR SELECT TO anon USING (is_active = TRUE);

CREATE POLICY "anon_read_public" ON public.webinars
  FOR SELECT TO anon USING (is_archived = FALSE);

CREATE POLICY "anon_read_public" ON public.survey_questions
  FOR SELECT TO anon USING (is_active = TRUE);

-- Explicit GRANTS (mencegah error permission denied)
REVOKE ALL ON TABLE public.attendances, public.import_batches, public.survey_responses FROM anon;
GRANT SELECT ON public.app_settings, public.master_employment_statuses, public.master_ranks, public.master_units, public.webinars, public.survey_questions TO anon;
GRANT ALL ON public.app_settings, public.master_employment_statuses, public.master_ranks, public.master_units, public.webinars, public.import_batches, public.attendances, public.survey_questions, public.survey_responses TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. FUNGSI RPC (SECURITY DEFINER)
-- ----------------------------------------------------------------------------

-- 5.1 Submit Absensi Publik (Validasi Jendela Waktu Server WIB + Atomic Counter)
CREATE OR REPLACE FUNCTION public.submit_attendance(
  p_webinar_id BIGINT,
  p_full_name TEXT,
  p_employment_status TEXT,
  p_nip TEXT DEFAULT NULL,
  p_rank_grade TEXT DEFAULT NULL,
  p_position TEXT DEFAULT NULL,
  p_work_unit TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_whatsapp TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_webinar public.webinars%ROWTYPE;
  v_status public.master_employment_statuses%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_nip_norm TEXT;
  v_email_norm TEXT;
  v_wa_clean TEXT;
  v_next_seq INT;
  v_cert_no TEXT;
  v_new_id BIGINT;
  v_qr_token UUID;
BEGIN
  -- Kunci baris webinar agar nomor sertifikat atomik & anti-bentrok
  SELECT * INTO v_webinar
  FROM public.webinars
  WHERE id = p_webinar_id AND is_archived = FALSE
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Webinar tidak ditemukan atau sudah diarsipkan.');
  END IF;

  -- Validasi jendela waktu absensi di sisi server (WIB / TIMESTAMPTZ UTC)
  IF v_webinar.attendance_override = 'closed' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Presensi untuk webinar ini sedang ditutup oleh panitia.');
  ELSIF v_webinar.attendance_override = 'auto' THEN
    IF v_webinar.attendance_start IS NOT NULL AND v_now < v_webinar.attendance_start THEN
      RETURN jsonb_build_object('success', FALSE, 'error', 'Presensi untuk webinar ini belum dibuka.');
    END IF;
    IF v_webinar.attendance_end IS NOT NULL AND v_now > v_webinar.attendance_end THEN
      RETURN jsonb_build_object('success', FALSE, 'error', 'Waktu presensi untuk webinar ini sudah berakhir.');
    END IF;
  END IF;

  -- Validasi wajib dasar
  IF COALESCE(TRIM(p_full_name), '') = '' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Nama lengkap wajib diisi.');
  END IF;
  IF COALESCE(TRIM(p_employment_status), '') = '' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Status kepegawaian wajib dipilih.');
  END IF;

  v_email_norm := public.normalize_email(p_email);
  IF v_email_norm IS NULL OR v_email_norm !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Alamat email tidak valid.');
  END IF;

  v_wa_clean := TRIM(COALESCE(p_whatsapp, ''));
  IF regexp_replace(v_wa_clean, '[^0-9]', '', 'g') = '' OR LENGTH(regexp_replace(v_wa_clean, '[^0-9]', '', 'g')) < 8 THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Nomor WhatsApp wajib diisi dengan benar.');
  END IF;

  -- Cek aturan dinamis dari master status kepegawaian
  SELECT * INTO v_status
  FROM public.master_employment_statuses
  WHERE LOWER(TRIM(name)) = LOWER(TRIM(p_employment_status)) AND is_active = TRUE
  LIMIT 1;

  v_nip_norm := public.normalize_nip(p_nip);
  IF FOUND THEN
    IF v_status.wajib_nip AND v_nip_norm IS NULL THEN
      RETURN jsonb_build_object('success', FALSE, 'error', 'NIP wajib diisi untuk status ' || v_status.name || '.');
    END IF;
    IF v_status.wajib_pangkat AND COALESCE(TRIM(p_rank_grade), '') = '' THEN
      RETURN jsonb_build_object('success', FALSE, 'error', 'Pangkat/Golongan wajib dipilih untuk status ' || v_status.name || '.');
    END IF;
    IF v_status.wajib_jabatan_unit THEN
      IF COALESCE(TRIM(p_position), '') = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Jabatan wajib diisi untuk status ' || v_status.name || '.');
      END IF;
      IF COALESCE(TRIM(p_work_unit), '') = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unit Kerja wajib diisi untuk status ' || v_status.name || '.');
      END IF;
    END IF;
  END IF;

  -- Counter atomik nomor sertifikat per webinar
  v_next_seq := GREATEST(COALESCE(v_webinar.cert_last_number, 0) + 1, COALESCE(v_webinar.cert_start_number, 1));
  UPDATE public.webinars
  SET cert_last_number = v_next_seq
  WHERE id = v_webinar.id;

  v_cert_no := public.format_cert_number(
    v_webinar.cert_number_template,
    v_next_seq,
    v_webinar.cert_digits,
    v_webinar.webinar_date
  );

  -- Simpan baris absensi (duplikasi peserta diperbolehkan sesuai PRD)
  INSERT INTO public.attendances (
    webinar_id, full_name, nip, nip_normalized, employment_status,
    rank_grade, position, work_unit, email, email_normalized,
    whatsapp, certificate_number, source, submitted_at
  ) VALUES (
    v_webinar.id,
    TRIM(p_full_name),
    CASE WHEN v_nip_norm IS NULL THEN NULL ELSE TRIM(p_nip) END,
    v_nip_norm,
    TRIM(p_employment_status),
    NULLIF(TRIM(COALESCE(p_rank_grade, '')), ''),
    NULLIF(TRIM(COALESCE(p_position, '')), ''),
    NULLIF(TRIM(COALESCE(p_work_unit, '')), ''),
    TRIM(p_email),
    v_email_norm,
    v_wa_clean,
    v_cert_no,
    'form',
    v_now
  )
  RETURNING id, qr_token INTO v_new_id, v_qr_token;

  RETURN jsonb_build_object(
    'success', TRUE,
    'attendance_id', v_new_id,
    'webinar_id', v_webinar.id,
    'webinar_title', v_webinar.title,
    'webinar_date', v_webinar.webinar_date,
    'full_name', TRIM(p_full_name),
    'certificate_number', v_cert_no,
    'qr_token', v_qr_token,
    'submitted_at', v_now,
    'is_certificate_published', v_webinar.is_certificate_published
  );
END;
$$;

-- 5.2 Pencarian Sertifikat Publik (NIP Lengkap atau Email; anti-bocor massal)
CREATE OR REPLACE FUNCTION public.search_certificates(p_query TEXT)
RETURNS TABLE (
  attendance_id BIGINT,
  webinar_id BIGINT,
  webinar_title TEXT,
  webinar_date DATE,
  full_name TEXT,
  nip TEXT,
  employment_status TEXT,
  rank_grade TEXT,
  "position" TEXT,
  work_unit TEXT,
  email TEXT,
  whatsapp TEXT,
  certificate_number TEXT,
  qr_token UUID,
  submitted_at TIMESTAMPTZ,
  is_certificate_published BOOLEAN,
  cert_bg_url TEXT,
  cert_layout JSONB,
  enable_qr BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw TEXT := TRIM(COALESCE(p_query, ''));
  v_is_email BOOLEAN := FALSE;
  v_norm TEXT;
BEGIN
  -- Blokir input kosong, strip, nol, atau terlalu pendek
  IF v_raw = '' OR v_raw IN ('-', '--', '0', '00', 'null', 'NULL', 'none', 'NONE') THEN
    RETURN;
  END IF;

  IF POSITION('@' IN v_raw) > 0 THEN
    v_is_email := TRUE;
    v_norm := LOWER(v_raw);
    IF v_norm !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
      RETURN;
    END IF;
  ELSE
    v_norm := regexp_replace(v_raw, '[^0-9]', '', 'g');
    -- Blokir NIP yang hanya nol / terlalu pendek (minimal 8 digit)
    IF v_norm = '' OR v_norm ~ '^0+$' OR LENGTH(v_norm) < 8 THEN
      RETURN;
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    a.id AS attendance_id,
    w.id AS webinar_id,
    w.title AS webinar_title,
    w.webinar_date,
    a.full_name,
    CASE WHEN w.is_certificate_published THEN a.nip ELSE NULL END AS nip,
    a.employment_status,
    CASE WHEN w.is_certificate_published THEN a.rank_grade ELSE NULL END AS rank_grade,
    CASE WHEN w.is_certificate_published THEN a.position ELSE NULL END AS "position",
    a.work_unit,
    CASE WHEN w.is_certificate_published THEN a.email ELSE NULL END AS email,
    CASE WHEN w.is_certificate_published THEN a.whatsapp ELSE NULL END AS whatsapp,
    CASE WHEN w.is_certificate_published THEN a.certificate_number ELSE NULL END AS certificate_number,
    CASE WHEN w.is_certificate_published THEN a.qr_token ELSE NULL END AS qr_token,
    a.submitted_at,
    w.is_certificate_published,
    CASE WHEN w.is_certificate_published THEN w.cert_bg_url ELSE NULL END AS cert_bg_url,
    CASE WHEN w.is_certificate_published THEN w.cert_layout ELSE '{}'::jsonb END AS cert_layout,
    w.enable_qr
  FROM public.attendances a
  INNER JOIN public.webinars w ON w.id = a.webinar_id
  WHERE w.is_archived = FALSE
    AND (
      (v_is_email AND a.email_normalized = v_norm)
      OR
      (NOT v_is_email AND a.nip_normalized = v_norm)
    )
  ORDER BY a.submitted_at DESC;
END;
$$;

-- 5.3 Verifikasi QR Code Sertifikat (HANYA data aman privasi)
CREATE OR REPLACE FUNCTION public.verify_certificate(p_qr_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec RECORD;
BEGIN
  IF p_qr_token IS NULL THEN
    RETURN jsonb_build_object('is_valid', FALSE);
  END IF;

  SELECT
    a.certificate_number,
    a.full_name,
    a.work_unit,
    w.title AS webinar_title,
    w.webinar_date,
    w.is_certificate_published
  INTO v_rec
  FROM public.attendances a
  INNER JOIN public.webinars w ON w.id = a.webinar_id
  WHERE a.qr_token = p_qr_token
    AND w.is_archived = FALSE
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('is_valid', FALSE);
  END IF;

  IF NOT v_rec.is_certificate_published THEN
    RETURN jsonb_build_object(
      'is_valid', FALSE,
      'is_pending', TRUE,
      'message', 'Sertifikat ini sedang dalam proses verifikasi panitia.'
    );
  END IF;

  RETURN jsonb_build_object(
    'is_valid', TRUE,
    'certificate_number', v_rec.certificate_number,
    'full_name', v_rec.full_name,
    'webinar_title', v_rec.webinar_title,
    'webinar_date', v_rec.webinar_date,
    'work_unit', COALESCE(v_rec.work_unit, '-')
  );
END;
$$;

-- 5.4 Submit Survei Kepuasan Publik (Snapshot Pertanyaan)
CREATE OR REPLACE FUNCTION public.submit_survey(
  p_webinar_id BIGINT,
  p_attendance_id BIGINT DEFAULT NULL,
  p_respondent_identifier TEXT DEFAULT NULL,
  p_overall_rating INT DEFAULT NULL,
  p_answers_json JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_exists BOOLEAN;
  v_valid_attendance BIGINT := NULL;
  v_rating INT := p_overall_rating;
  v_id BIGINT;
BEGIN
  SELECT EXISTS(SELECT 1 FROM public.webinars WHERE id = p_webinar_id AND is_archived = FALSE)
  INTO v_exists;

  IF NOT v_exists THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Webinar tidak ditemukan.');
  END IF;

  IF p_answers_json IS NULL OR jsonb_typeof(p_answers_json) <> 'array' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Format jawaban survei tidak valid.');
  END IF;

  -- Pastikan attendance_id benar-benar milik webinar ini bila diberikan
  IF p_attendance_id IS NOT NULL THEN
    SELECT id INTO v_valid_attendance
    FROM public.attendances
    WHERE id = p_attendance_id AND webinar_id = p_webinar_id
    LIMIT 1;
  END IF;

  IF v_rating IS NOT NULL AND (v_rating < 1 OR v_rating > 5) THEN
    v_rating := NULL;
  END IF;

  INSERT INTO public.survey_responses (
    webinar_id, attendance_id, respondent_identifier, overall_rating, answers_json, submitted_at
  ) VALUES (
    p_webinar_id,
    v_valid_attendance,
    NULLIF(TRIM(COALESCE(p_respondent_identifier, '')), ''),
    v_rating,
    p_answers_json,
    NOW()
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('success', TRUE, 'response_id', v_id);
END;
$$;

-- 5.5 Rata-rata Rating Survei per Webinar (untuk bintang di kartu publik)
CREATE OR REPLACE FUNCTION public.get_webinar_ratings()
RETURNS TABLE (
  webinar_id BIGINT,
  avg_rating NUMERIC(3,1),
  total_responses BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    sr.webinar_id,
    ROUND(AVG(sr.overall_rating)::NUMERIC, 1) AS avg_rating,
    COUNT(*)::BIGINT AS total_responses
  FROM public.survey_responses sr
  INNER JOIN public.webinars w ON w.id = sr.webinar_id
  WHERE w.is_archived = FALSE
    AND sr.overall_rating IS NOT NULL
  GROUP BY sr.webinar_id;
$$;

-- 5.6 Ambil Pertanyaan Survei Publik (Per webinar, fallback ke Template Global)
CREATE OR REPLACE FUNCTION public.get_active_survey_questions(p_webinar_id BIGINT)
RETURNS TABLE (
  id BIGINT,
  webinar_id BIGINT,
  question_text TEXT,
  question_type TEXT,
  options_json JSONB,
  is_required BOOLEAN,
  sort_order INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.survey_questions sq
    WHERE sq.webinar_id = p_webinar_id AND sq.is_active = TRUE
  ) THEN
    RETURN QUERY
    SELECT sq.id, sq.webinar_id, sq.question_text, sq.question_type, sq.options_json, sq.is_required, sq.sort_order
    FROM public.survey_questions sq
    WHERE sq.webinar_id = p_webinar_id AND sq.is_active = TRUE
    ORDER BY sq.sort_order ASC, sq.id ASC;
  ELSE
    RETURN QUERY
    SELECT sq.id, sq.webinar_id, sq.question_text, sq.question_type, sq.options_json, sq.is_required, sq.sort_order
    FROM public.survey_questions sq
    WHERE sq.webinar_id IS NULL AND sq.is_active = TRUE
    ORDER BY sq.sort_order ASC, sq.id ASC;
  END IF;
END;
$$;

-- 5.7 Bulk Import Attendances per Chunk (Khusus Admin Authenticated)
CREATE OR REPLACE FUNCTION public.bulk_import_attendances(
  p_webinar_id BIGINT,
  p_batch_id UUID,
  p_rows JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_webinar public.webinars%ROWTYPE;
  v_item JSONB;
  v_next_seq INT;
  v_cert_no TEXT;
  v_manual_no TEXT;
  v_full_name TEXT;
  v_nip TEXT;
  v_nip_norm TEXT;
  v_email TEXT;
  v_email_norm TEXT;
  v_wa TEXT;
  v_submitted TIMESTAMPTZ;
  v_count INT := 0;
BEGIN
  IF auth.role() <> 'authenticated' THEN
    RAISE EXCEPTION 'Akses ditolak: hanya administrator yang dapat mengimpor data.';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Data chunk tidak valid.');
  END IF;

  SELECT * INTO v_webinar
  FROM public.webinars
  WHERE id = p_webinar_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Webinar tujuan tidak ditemukan.');
  END IF;

  v_next_seq := COALESCE(v_webinar.cert_last_number, 0);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    v_full_name := TRIM(COALESCE(v_item->>'full_name', ''));
    IF v_full_name = '' THEN
      CONTINUE;
    END IF;

    v_nip := NULLIF(TRIM(COALESCE(v_item->>'nip', '')), '');
    v_nip_norm := public.normalize_nip(v_nip);
    v_email := NULLIF(TRIM(COALESCE(v_item->>'email', '')), '');
    v_email_norm := public.normalize_email(v_email);
    v_wa := NULLIF(TRIM(COALESCE(v_item->>'whatsapp', '')), '');
    v_manual_no := NULLIF(TRIM(COALESCE(v_item->>'certificate_number', '')), '');

    IF v_manual_no IS NOT NULL THEN
      v_cert_no := v_manual_no;
    ELSE
      v_next_seq := GREATEST(v_next_seq + 1, COALESCE(v_webinar.cert_start_number, 1));
      v_cert_no := public.format_cert_number(
        v_webinar.cert_number_template,
        v_next_seq,
        v_webinar.cert_digits,
        v_webinar.webinar_date
      );
    END IF;

    BEGIN
      IF NULLIF(TRIM(COALESCE(v_item->>'submitted_at', '')), '') IS NOT NULL THEN
        v_submitted := (v_item->>'submitted_at')::TIMESTAMPTZ;
      ELSE
        v_submitted := NOW();
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_submitted := NOW();
    END;

    INSERT INTO public.attendances (
      webinar_id, full_name, nip, nip_normalized, employment_status,
      rank_grade, position, work_unit, email, email_normalized,
      whatsapp, certificate_number, source, import_batch_id, submitted_at
    ) VALUES (
      p_webinar_id,
      v_full_name,
      CASE WHEN v_nip_norm IS NULL THEN v_nip ELSE v_nip END,
      v_nip_norm,
      NULLIF(TRIM(COALESCE(v_item->>'employment_status', '')), ''),
      NULLIF(TRIM(COALESCE(v_item->>'rank_grade', '')), ''),
      NULLIF(TRIM(COALESCE(v_item->>'position', '')), ''),
      NULLIF(TRIM(COALESCE(v_item->>'work_unit', '')), ''),
      v_email,
      v_email_norm,
      v_wa,
      v_cert_no,
      'import',
      p_batch_id,
      v_submitted
    );

    v_count := v_count + 1;
  END LOOP;

  UPDATE public.webinars
  SET cert_last_number = v_next_seq
  WHERE id = p_webinar_id;

  UPDATE public.import_batches
  SET total_rows = total_rows + v_count
  WHERE id = p_batch_id;

  RETURN jsonb_build_object('success', TRUE, 'inserted', v_count, 'last_number', v_next_seq);
END;
$$;

-- 5.8 Statistik Ringkasan Dashboard Admin
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_webinars INT;
  v_active_webinars INT;
  v_total_attendances BIGINT;
  v_total_surveys BIGINT;
  v_avg_rating NUMERIC(3,2);
  v_per_webinar JSONB;
BEGIN
  IF auth.role() <> 'authenticated' THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE is_archived = FALSE)
  INTO v_total_webinars, v_active_webinars
  FROM public.webinars;

  SELECT COUNT(*) INTO v_total_attendances FROM public.attendances;
  SELECT COUNT(*), ROUND(AVG(overall_rating)::NUMERIC, 2)
  INTO v_total_surveys, v_avg_rating
  FROM public.survey_responses
  WHERE overall_rating IS NOT NULL;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_per_webinar
  FROM (
    SELECT
      w.id,
      w.title,
      w.webinar_date,
      w.is_certificate_published,
      w.is_archived,
      (SELECT COUNT(*) FROM public.attendances a WHERE a.webinar_id = w.id) AS participant_count,
      (SELECT COUNT(*) FROM public.survey_responses sr WHERE sr.webinar_id = w.id) AS survey_count,
      (SELECT ROUND(AVG(sr.overall_rating)::NUMERIC, 1) FROM public.survey_responses sr WHERE sr.webinar_id = w.id AND sr.overall_rating IS NOT NULL) AS avg_rating
    FROM public.webinars w
    ORDER BY w.webinar_date DESC, w.id DESC
    LIMIT 12
  ) t;

  RETURN jsonb_build_object(
    'total_webinars', v_total_webinars,
    'active_webinars', v_active_webinars,
    'total_attendances', v_total_attendances,
    'total_surveys', v_total_surveys,
    'avg_rating', COALESCE(v_avg_rating, 0),
    'per_webinar', v_per_webinar
  );
END;
$$;

-- Explicit EXECUTE grants
GRANT EXECUTE ON FUNCTION public.submit_attendance(BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_certificates(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_certificate(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_survey(BIGINT, BIGINT, TEXT, INT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_webinar_ratings() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_survey_questions(BIGINT) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.bulk_import_attendances(BIGINT, UUID, JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.bulk_import_attendances(BIGINT, UUID, JSONB) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_admin_dashboard_stats() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. SEED DATA AWAL REFERENSI (AMAN DIJALANKAN ULANG / IDEMPOTENT)
-- ----------------------------------------------------------------------------
INSERT INTO public.app_settings (id, portal_title, portal_tagline)
VALUES (1, 'Portal Webinar & Sertifikat', 'Platform Webinar, Presensi Digital, dan Unduh Sertifikat Resmi')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.master_employment_statuses (name, wajib_nip, wajib_pangkat, wajib_jabatan_unit, sort_order)
SELECT v.name, v.wajib_nip, v.wajib_pangkat, v.wajib_jabatan_unit, v.sort_order
FROM (VALUES
  ('PNS', TRUE, TRUE, TRUE, 1),
  ('PPPK', TRUE, TRUE, TRUE, 2),
  ('PPPK Paruh Waktu', TRUE, FALSE, TRUE, 3),
  ('Non-ASN / Honorer', FALSE, FALSE, FALSE, 4),
  ('Umum / Swasta / Mahasiswa', FALSE, FALSE, FALSE, 5)
) AS v(name, wajib_nip, wajib_pangkat, wajib_jabatan_unit, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.master_employment_statuses);

INSERT INTO public.master_ranks (name, sort_order)
SELECT v.name, v.sort_order
FROM (VALUES
  ('Juru Muda (I/a)', 1), ('Juru Muda Tk. I (I/b)', 2), ('Juru (I/c)', 3), ('Juru Tk. I (I/d)', 4),
  ('Pengatur Muda (II/a)', 5), ('Pengatur Muda Tk. I (II/b)', 6), ('Pengatur (II/c)', 7), ('Pengatur Tk. I (II/d)', 8),
  ('Penata Muda (III/a)', 9), ('Penata Muda Tk. I (III/b)', 10), ('Penata (III/c)', 11), ('Penata Tk. I (III/d)', 12),
  ('Pembina (IV/a)', 13), ('Pembina Tk. I (IV/b)', 14), ('Pembina Utama Muda (IV/c)', 15),
  ('Pembina Utama Madya (IV/d)', 16), ('Pembina Utama (IV/e)', 17),
  ('Golongan V', 18), ('Golongan VII', 19), ('Golongan IX', 20), ('Golongan X', 21)
) AS v(name, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.master_ranks);

INSERT INTO public.survey_questions (webinar_id, question_text, question_type, options_json, is_required, sort_order)
SELECT v.webinar_id, v.question_text, v.question_type, v.options_json::jsonb, v.is_required, v.sort_order
FROM (VALUES
  (NULL::BIGINT, 'Bagaimana penilaian Anda terhadap kualitas materi & narasumber webinar ini?', 'rating', NULL, TRUE, 1),
  (NULL::BIGINT, 'Bagaimana kenyamanan teknis pelaksanaan (Zoom/YouTube/Presensi)?', 'choice', '["Sangat Baik","Baik","Cukup","Perlu Ditingkatkan"]', TRUE, 2),
  (NULL::BIGINT, 'Kritik, saran, atau usulan topik webinar berikutnya:', 'text', NULL, FALSE, 3)
) AS v(webinar_id, question_text, question_type, options_json, is_required, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.survey_questions WHERE webinar_id IS NULL);

-- ----------------------------------------------------------------------------
-- 7. STORAGE BUCKETS & POLICIES (Jalankan jika storage.buckets dapat diakses)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('webinar-covers', 'webinar-covers', TRUE),
  ('certificate-templates', 'certificate-templates', TRUE),
  ('portal-assets', 'portal-assets', TRUE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "public_read_webinar_assets" ON storage.objects;
CREATE POLICY "public_read_webinar_assets" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id IN ('webinar-covers', 'certificate-templates', 'portal-assets'));

DROP POLICY IF EXISTS "admin_insert_webinar_assets" ON storage.objects;
CREATE POLICY "admin_insert_webinar_assets" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('webinar-covers', 'certificate-templates', 'portal-assets'));

DROP POLICY IF EXISTS "admin_update_webinar_assets" ON storage.objects;
CREATE POLICY "admin_update_webinar_assets" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id IN ('webinar-covers', 'certificate-templates', 'portal-assets'));

DROP POLICY IF EXISTS "admin_delete_webinar_assets" ON storage.objects;
CREATE POLICY "admin_delete_webinar_assets" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id IN ('webinar-covers', 'certificate-templates', 'portal-assets'));
