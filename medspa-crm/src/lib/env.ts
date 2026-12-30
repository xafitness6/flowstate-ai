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
