// Sends queued texts through Twilio's public Messages API with the owner's own keys.
import { mutate, readDB } from "./store";
import { twilio } from "./env";
import { digits } from "./format";
import type { DB, Message } from "./types";

const MAX_ATTEMPTS = 3, BATCH = 20, FRESH_MS = 24 * 3600_000, STUCK_MS = 10 * 60_000;

const due = (db: DB, allow: Set<string>, now: number) => db.messages.filter((m) =>
  m.direction === "out" && m.channel === "sms" && m.status === "queued" && allow.has(digits(m.phone)) && now - Date.parse(m.at) < FRESH_MS);
const stuck = (m: Message, now: number) => m.status === "sending" && now - Date.parse(m.claimedAt ?? m.at) > STUCK_MS;

export async function deliver() {
  const cfg = twilio();
  const out = { sent: 0, failed: 0, retry: 0 };
  if (!cfg) return out;
  const now = Date.now();
  const snapshot = await readDB();
  if (!due(snapshot, cfg.allow, now).length && !snapshot.messages.some((m) => stuck(m, now))) return out;

  // Claim first, send second: two runs can never pick up the same message.
  const claimed = await mutate((db) => {
    // A send that never reported back may have gone out. Do not risk texting twice.
    for (const m of db.messages) if (stuck(m, now)) { m.status = "failed"; m.error = "Outcome unknown; not resent"; }
    const optedOut = new Set(db.clients.filter((c) => !c.smsConsent).map((c) => digits(c.phone)));
    const batch: { id: string; to: string; body: string }[] = [];
    for (const m of due(db, cfg.allow, now)) {
      if (optedOut.has(digits(m.phone))) { m.status = "failed"; m.error = "No text consent"; continue; }
      if (batch.length === BATCH) break;
      m.status = "sending";
      m.claimedAt = new Date(now).toISOString();
      m.attempts = (m.attempts ?? 0) + 1;
      batch.push({ id: m.id, to: m.phone, body: m.body });
    }
    return batch;
  });

  for (const msg of claimed) {
    let providerId = "", error = "", retryable = false;
    try {
      const res = await fetch(`${cfg.base}/2010-04-01/Accounts/${cfg.sid}/Messages.json`, {
        method: "POST",
        headers: { authorization: `Basic ${btoa(`${cfg.sid}:${cfg.token}`)}` },
        body: new URLSearchParams({ To: msg.to, From: cfg.from, Body: msg.body }),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json().catch(() => ({}))) as { sid?: string; code?: number };
      if (res.ok) providerId = json.sid ?? "";
      else { error = `Twilio ${res.status}${json.code ? ` code ${json.code}` : ""}`; retryable = res.status === 429 || res.status >= 500; }
    } catch {
      error = "No answer from Twilio; not resent"; // it may have been accepted
    }
    await mutate((db) => {
      const m = db.messages.find((x) => x.id === msg.id);
      if (!m) return;
      m.providerId = providerId || undefined;
      m.error = error || undefined;
      m.status = !error ? "sent" : retryable && (m.attempts ?? 0) < MAX_ATTEMPTS ? "queued" : "failed";
    });
    if (!error) out.sent++;
    else if (retryable) out.retry++;
    else out.failed++;
  }
  return out;
}
