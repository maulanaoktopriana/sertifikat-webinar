/**
 * KONFIGURASI SUPABASE - PORTAL WEBINAR & SERTIFIKAT
 * ------------------------------------------------------------------
 * Isi SUPABASE_URL dan SUPABASE_ANON_KEY dengan kredensial dari
 * Dashboard Supabase -> Project Settings -> API.
 * PERINGATAN: Jangan pernah menaruh service_role key di frontend!
 */
window.APP_CONFIG = {
  SUPABASE_URL: "https://ejmiwhiyiuvuwyrvsrdh.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_Nrie_P4UIIYW0jovN2Sy7A_ND3T8k9T",
  TIMEZONE: "Asia/Jakarta",
  // Nama simulasi tepat 55 karakter untuk pengujian auto-shrink di Editor Sertifikat
  SIMULATION_LONG_NAME: "Dr. H. Muhammad Fauzan Pratama Wijaya, S.Kom., M.Pd.Si.",
  // Ukuran kanvas internal untuk render PDF A4 Landscape (297 x 210 mm)
  CERT_CANVAS_WIDTH: 2970,
  CERT_CANVAS_HEIGHT: 2100
};
