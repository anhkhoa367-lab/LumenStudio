// LUMEN CINEMA public client configuration.
// This file is served to browsers. Only use the Supabase publishable key here.
// NEVER place a service_role/secret key, database password, or OAuth client secret here.
window.LUMEN_CONFIG = {
  supabaseUrl: "https://ndjdqanjqhvaptmvmjwv.supabase.co",
  supabaseAnonKey: "sb_publishable_VJiCNz-5_dHY68vG7nCxwA_YMT7TCBC",
  googleEnabled: false, // Enable only after a guardian/owner configures Google OAuth in Supabase.
  emailOtpEnabled: false, // Enable only after setting OTP email templates and confirming email delivery.
  // Direct Supabase Storage hostname used for resumable TUS uploads.
  storageEndpoint: "https://ndjdqanjqhvaptmvmjwv.storage.supabase.co/storage/v1/upload/resumable"
};
