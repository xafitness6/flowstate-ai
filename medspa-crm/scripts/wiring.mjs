// Integration wiring tests. Run the app with the test values in scripts/wiring.env, then: npm run test:wiring
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

const BASE = process.env.BASE_URL ?? "http://localhost:3200";
const JOBS = "test-jobs-key", TW = "test-twilio-token", WH = "whsec_test", ALLOWED = "+15550001111";
let failures = 0;
const check = (ok, name) => {
  console.log(`${ok ? "ok" : "FAIL"} - ${name}`);
  if (!ok) failures++;
};

// A fake Twilio on loopback records what the app would have sent.
const sent = [];
const fake = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    sent.push(Object.fromEntries(new URLSearchParams(body)));
    res.writeHead(201, { "content-type": "application/json" });
    res.end(JSON.stringify({ sid: `SM${sent.length}` }));
  });
}).listen(4545, "127.0.0.1");

const job = (key = JOBS) => fetch(`${BASE}/api/jobs/run`, { method: "POST", headers: { authorization: `Bearer ${key}` } });

const inbound = (fields, token = TW) => {
  const url = `${BASE}/api/webhooks/twilio`;
  const payload = url + Object.keys(fields).sort().map((k) => k + fields[k]).join("");
  const sig = createHmac("sha1", token).update(payload).digest("base64");
  return fetch(url, { method: "POST", headers: { "x-twilio-signature": sig }, body: new URLSearchParams(fields) });
};

const stripe = (event, secret = WH, age = 0) => {
  const raw = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000) - age;
  const v1 = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return fetch(`${BASE}/api/webhooks/stripe`, { method: "POST", headers: { "stripe-signature": `t=${t},v1=${v1}` }, body: raw });
};
const completed = (id) => ({
  id,
  type: "checkout.session.completed",
  data: { object: { payment_status: "paid", amount_total: 5000, metadata: { appointment_id: "none" } } },
});

check((await job("wrong")).status === 401, "jobs reject a wrong key");
const first = await (await job()).json();
check(typeof first.reminders === "number", `jobs run (${first.reminders} reminders queued, ${first.sent} sent)`);
const second = await (await job()).json();
check(second.reminders === 0 || first.reminders === 200, "running again does not remind twice");
check(sent.every((m) => m.To === ALLOWED), "nothing sent outside the allow list");

check((await inbound({ From: ALLOWED, Body: "hi", MessageSid: "SMbad" }, "not-the-token")).status === 403, "Twilio webhook rejects a bad signature");
const sid = `SMin${Date.now()}`;
check((await inbound({ From: ALLOWED, Body: "Do you have Saturday?", MessageSid: sid })).status === 200, "Twilio webhook accepts a signed text");
check((await inbound({ From: ALLOWED, Body: "Do you have Saturday?", MessageSid: sid })).status === 200, "a Twilio retry is accepted");

check((await stripe(completed("evt_bad"), "wrong")).status === 400, "Stripe webhook rejects a bad signature");
check((await stripe(completed("evt_old"), WH, 3600)).status === 400, "Stripe webhook rejects a stale event");
check((await stripe(completed(`evt_${Date.now()}`))).status === 200, "Stripe webhook accepts a signed event");

// Consent decides whether a queued text actually leaves, and it leaves exactly once.
const api = async (path, body) => (await fetch(`${BASE}${path}`, {
  method: "POST", headers: { authorization: `Bearer ${process.env.MEDSPA_VOICE_API_KEY ?? "dev-voice-key"}`, "content-type": "application/json" }, body: JSON.stringify(body),
})).json();
const date = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10);
const open = await api("/api/voice/tools/check_availability", { location: "Buckhead", service: "HydraFacial", date });
await api("/api/voice/tools/book_appointment", { location: "Buckhead", service: "HydraFacial", start: open.slots?.[0]?.start, name: "Wiring Test", phone: ALLOWED });
const missedCall = () => api("/api/voice/vapi", { message: { type: "end-of-call-report", call: { id: `wiring-${Date.now()}` }, customer: { number: ALLOWED }, startedAt: new Date(Date.now() + 120_000).toISOString(), endedAt: new Date(Date.now() + 123_000).toISOString() } });
const textsAfterRun = async () => {
  const before = sent.length;
  await job();
  await job();
  return sent.length - before;
};
const say = (word) => inbound({ From: ALLOWED, Body: word, MessageSid: `SM${word}${Date.now()}` });

await say("STOP");
await missedCall();
check((await textsAfterRun()) === 0, "no text after STOP");
await say("START");
await missedCall();
check((await textsAfterRun()) === 1, "after START the text is sent exactly once");
check(sent.every((m) => m.To === ALLOWED), "every send went to the allow-listed number");

fake.close();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
