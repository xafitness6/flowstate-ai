const isProd = process.env.NODE_ENV === "production";

function need(name: string, devFallback: string) {
  const v = process.env[name];
  if (v) return v;
  if (isProd) throw new Error(`${name} must be set in production`);
  return devFallback;
}
export const sessionSecret = () => need("MEDSPA_SESSION_SECRET", "dev-only-session-secret");
export const demoPassword = () => need("MEDSPA_DEMO_PASSWORD", "glow-demo");
export const voiceKey = () => need("MEDSPA_VOICE_API_KEY", "dev-voice-key");

// Optional integrations. Each stays off until all of its variables are set.
export function twilio() {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from, MEDSPA_SMS_ALLOWLIST: list, TWILIO_API_BASE: base } = process.env;
  if (!sid || !token || !from) return null;
  return {
    sid, token, from,
    // Demo safety: only numbers listed here are ever texted.
    allow: new Set((list ?? "").split(",").map((n) => n.replace(/\D/g, "").slice(-10)).filter(Boolean)),
    // Overridable only to a loopback fake, for tests.
    base: base?.startsWith("http://127.0.0.1:") ? base : "https://api.twilio.com",
  };
}
export function stripe() {
  const { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: webhookSecret, MEDSPA_DEPOSIT_USD: usd } = process.env;
  // The demo refuses live keys, so it cannot take real money.
  if (!key?.startsWith("sk_test_") || !webhookSecret) return null;
  const currency = process.env.MEDSPA_CURRENCY === "cad" ? "cad" : "usd";
  return { key, webhookSecret, currency, deposit: Math.max(0, Math.round(Number(usd ?? 50) || 0)) };
}
export function sheets() {
  const { GOOGLE_SERVICE_ACCOUNT_EMAIL: email, GOOGLE_PRIVATE_KEY: key, MEDSPA_SHEET_ID: sheetId, GOOGLE_API_BASE: base } = process.env;
  if (!email || !key || !sheetId) return null;
  const local = base?.startsWith("http://127.0.0.1:") ? base : null; // tests only
  return { email, key: key.replace(/\\n/g, "\n"), sheetId, base: local ?? "https://sheets.googleapis.com", tokenUrl: local ? `${local}/token` : "https://oauth2.googleapis.com/token" };
}
/** Lets another system push records in. Off until set. */
export const connectorKey = () => ((process.env.MEDSPA_CONNECTOR_KEY?.length ?? 0) >= 24 ? process.env.MEDSPA_CONNECTOR_KEY! : null);
export const jobsKey = () => process.env.MEDSPA_JOBS_KEY || null;
export const publicUrl = () => process.env.MEDSPA_PUBLIC_URL?.replace(/\/$/, "") || null;
