// End-to-end check of the voice API against a running server. It books and cancels real demo records.
//   BASE_URL=http://localhost:3200 npm test
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

const base = process.env.BASE_URL ?? "http://localhost:3200";
const key = process.env.MEDSPA_VOICE_API_KEY ?? "dev-voice-key";
const retellKey = process.env.RETELL_API_KEY;

async function post(path, body, headers = { authorization: `Bearer ${key}` }) {
  const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const tool = async (name, args) => (await post(`/api/voice/tools/${name}`, args)).body;
const step = (s) => console.log("ok -", s);

assert.equal((await post("/api/voice/tools/list_services", {}, {})).status, 401);
assert.equal((await post("/api/voice/tools/list_services", {}, { authorization: "Bearer nope" })).status, 401);
step("rejects missing and wrong keys");

assert.equal((await tool("list_locations", {})).locations.length, 6);
const date = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
const av = await tool("check_availability", { location: "Buckhead", service: "HydraFacial", date });
assert.ok(av.ok && av.slots.length > 0, JSON.stringify(av));
step(`availability: ${av.slots.length} slots on ${av.date}`);

const phone = `555${String(Date.now()).slice(-7)}`;
const args = { location: "Buckhead", service: "HydraFacial", start: av.slots[0].start, name: "Test Caller", phone };
const first = await tool("book_appointment", args);
assert.ok(first.ok, JSON.stringify(first));
assert.equal((await tool("book_appointment", args)).appointment_id, first.appointment_id);
step("books once, even when the platform retries");

const found = await tool("lookup_client", { phone });
assert.equal(found.firstName, "Test");
assert.equal(found.upcoming.length, 1);
assert.ok(!JSON.stringify(found).includes("notes"));
assert.equal((await tool("cancel_appointment", { appointment_id: first.appointment_id, phone: "5550000000" })).ok, false);
step("lookup is minimal; another phone cannot cancel");

assert.equal((await tool("book_appointment", { ...args, start: "2020-01-01T15:00:00Z" })).ok, false);
assert.equal((await tool("book_appointment", { ...args, start: `${date}T08:00:00Z`, phone: "5551112222" })).ok, false);
step("refuses past and after-hours times");

// Fill one slot until it is full: each provider can take it only once.
let taken = 0;
for (let i = 0; i < 8; i++) {
  const r = await tool("book_appointment", { ...args, name: `Filler ${i}`, phone: `55530000${String(i).padStart(2, "0")}`, start: av.slots[1].start });
  if (!r.ok) break;
  taken++;
}
assert.ok(taken >= 1 && taken <= 3, `booked ${taken}`);
step(`no double booking (${taken} providers filled the slot)`);
for (let i = 0; i < taken; i++) {
  const p = `55530000${String(i).padStart(2, "0")}`;
  const { upcoming } = await tool("lookup_client", { phone: p });
  for (const a of upcoming) await tool("cancel_appointment", { appointment_id: a.appointment_id, phone: p });
}

const moved = await tool("reschedule_appointment", { appointment_id: first.appointment_id, phone, start: av.slots.at(-1).start });
assert.ok(moved.ok, JSON.stringify(moved));
assert.ok((await tool("cancel_appointment", { appointment_id: first.appointment_id, phone })).ok);
step("reschedules and cancels");

const vapi = await post("/api/voice/vapi", { message: { type: "tool-calls", toolCallList: [{ id: "tc_1", type: "function", function: { name: "request_callback", arguments: { phone, reason: "Question about aftercare" } } }] } });
assert.equal(vapi.body.results[0].toolCallId, "tc_1");
assert.equal(JSON.parse(vapi.body.results[0].result).ok, true);
const report = await post("/api/voice/vapi", { message: { type: "end-of-call-report", call: { id: `vapi-${phone}` }, customer: { number: `+1${phone}` }, startedAt: new Date(Date.now() - 90_000).toISOString(), endedAt: new Date().toISOString(), analysis: { summary: "Smoke test call", structuredData: { disposition: "callback_needed" } }, artifact: { transcript: "AI: Hello" } } });
assert.equal(report.status, 200);
step("Vapi tool call and end-of-call report");

const noConsent = await tool("send_deposit_link", { appointment_id: "x", phone, caller_agreed_to_text: "no" });
assert.equal(noConsent.ok, false);
assert.match(noConsent.error, /may text them/);
step("deposit link needs the caller's permission");

if (retellKey) {
  const raw = JSON.stringify({ event: "call_analyzed", call: { call_id: `retell-${phone}`, from_number: `+1${phone}`, duration_ms: 60000, call_analysis: { call_summary: "Retell smoke test" } } });
  const t = Date.now();
  const sig = `v=${t},d=${createHmac("sha256", retellKey).update(raw + t).digest("hex")}`;
  assert.equal((await post("/api/voice/retell", raw, { "x-retell-signature": sig })).status, 200);
  assert.equal((await post("/api/voice/retell", raw + " ", { "x-retell-signature": sig })).status, 401);
  step("Retell signature verified; tampered body rejected");
}
console.log("all passed");
