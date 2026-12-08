// Central place for environment configuration. Nothing here throws at import
// time, so the app still builds and renders a "not configured" message when a
// variable is missing.

export const supabaseConfig = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
};

export function isSupabaseConfigured() {
  return Boolean(supabaseConfig.url && supabaseConfig.publishableKey);
}

export function isSupabaseAdminConfigured() {
  return isSupabaseConfigured() && Boolean(process.env.SUPABASE_SECRET_KEY);
}

export const twilioConfig = {
  accountSid: process.env.TWILIO_ACCOUNT_SID ?? "",
  apiKeySid: process.env.TWILIO_API_KEY_SID ?? "",
  apiKeySecret: process.env.TWILIO_API_KEY_SECRET ?? "",
  // Needed only to check the signature on texts Twilio forwards to us.
  authToken: process.env.TWILIO_AUTH_TOKEN ?? "",
  // DEV SAFETY: when set, every outgoing text goes to this number instead of
  // the subscriber (use Twilio's Virtual Phone number). Leave unset only in
  // production, after the district's 10DLC campaign is approved.
  sandboxTo: process.env.SMS_SANDBOX_TO ?? "",
  // Sender used when a district has no messaging service or from-number yet.
  defaultFrom: process.env.TWILIO_DEFAULT_FROM ?? "",
};

export function isTwilioConfigured() {
  return Boolean(
    twilioConfig.accountSid && twilioConfig.apiKeySid && twilioConfig.apiKeySecret,
  );
}
