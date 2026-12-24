// LUMEN CINEMA public client configuration.
// This file is served to browsers. Only use the Supabase publishable key here.
// NEVER place a service_role/secret key, database password, or OAuth client secret here.
window.LUMEN_CONFIG = {
  supabaseUrl: "https://ndjdqanjqhvaptmvmjwv.supabase.co",
  supabaseAnonKey: "sb_publishable_VJiCNz-5_dHY68vG7nCxwA_YMT7TCBC",
  googleEnabled: false, // Set true only after configuring the Google provider in Supabase.
  // Direct Supabase Storage hostname used for resumable TUS uploads.
  storageEndpoint: "https://ndjdqanjqhvaptmvmjwv.storage.supabase.co/storage/v1/upload/resumable"
};
