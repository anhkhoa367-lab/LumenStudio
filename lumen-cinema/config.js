// LUMEN CINEMA public client configuration.
// Add your Supabase Project URL and publishable/anon key here.
// NEVER place a service_role key, database password, or other secret in this file.
window.LUMEN_CONFIG = {
  supabaseUrl: "https://YOUR_PROJECT_REF.supabase.co",
  supabaseAnonKey: "YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY",
  // Supabase recommends the direct storage hostname for large resumable uploads.
  storageEndpoint: "https://YOUR_PROJECT_REF.storage.supabase.co/storage/v1/upload/resumable"
};