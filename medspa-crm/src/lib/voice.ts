// The tools a voice agent can call. One implementation behind the Vapi, Retell and plain HTTP routes.
import { createHash, timingSafeEqual } from "node:crypto";
import { DISPOSITIONS, type CallOutcome, type Client, type DB, type Disposition, type Location } from "./types";
import { availability, book, BookingError, reschedule } from "./booking";
import { mutate, newId, readDB } from "./store";
import { fmtDay, fmtTime, isDate, parts, addDays } from "./time";
import { digits } from "./format";
import { emit } from "./automations";
import { publicUrl, stripe, voiceKey } from "./env";
import { depositCheckout } from "./payments";
import { deliver } from "./delivery";

const hash = (s: string) => createHash("sha256").update(s).digest();

export function authorized(req: Request) {
  const given = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? req.headers.get("x-api-key") ?? req.headers.get("x-vapi-secret") ?? "";
  return timingSafeEqual(hash(given), hash(voiceKey()));
}

type Param = { type: string; description: string };
type Tool = { name: string; description: string; params: Record<string, Param>; required: string[] };
export const TOOLS: Tool[] = ((): Tool[] => {
  const s = (description: string): Param => ({ type: "string", description });
  const location = s("Location name or id, e.g. 'Buckhead'");
  const service = s("Service name or id, e.g. 'HydraFacial'");
  const phone = s("Caller's phone number");
  const start = s("Exact 'start' value returned by check_availability");
  const appointment_id = s("Appointment id from lookup_client or book_appointment");
  return [
    { name: "list_locations", description: "Locations with addresses, phone and hours.", params: {}, required: [] },
    { name: "list_services", description: "Services with duration and starting price.", params: {}, required: [] },
    { name: "check_availability", description: "Open times for a service on a date.", params: { location, service, date: s("YYYY-MM-DD in the location's time zone") }, required: ["location", "service", "date"] },
    { name: "lookup_client", description: "Find a returning client and their upcoming appointments by phone.", params: { phone }, required: ["phone"] },
    { name: "book_appointment", description: "Book a time. Confirm details with the caller first.", params: { location, service, start, name: s("Caller's full name"), phone }, required: ["location", "service", "start", "name", "phone"] },
    { name: "reschedule_appointment", description: "Move an existing appointment.", params: { appointment_id, phone, start }, required: ["appointment_id", "phone", "start"] },
    { name: "cancel_appointment", description: "Cancel an existing appointment.", params: { appointment_id, phone }, required: ["appointment_id", "phone"] },
    { name: "send_deposit_link", description: "Text a secure deposit payment link for an appointment. Ask permission to text first. Never take card numbers by voice.", params: { appointment_id, phone, caller_agreed_to_text: s("'yes' only if the caller agreed to receive the text") }, required: ["appointment_id", "phone", "caller_agreed_to_text"] },
    { name: "capture_lead", description: "Save an interested caller who is not ready to book.", params: { location, name: s("Caller's name"), phone, interest: s("What they are interested in") }, required: ["location", "name", "phone"] },
    { name: "request_callback", description: "Ask a human to call back. Use for medical questions, complaints, or anything you are unsure about.", params: { location, name: s("Caller's name"), phone, reason: s("Why they need a person") }, required: ["phone", "reason"] },
  ];
})();

type Args = Record<string, unknown>;
const str = (a: Args, k: string) => (typeof a[k] === "string" ? (a[k] as string).trim().slice(0, 500) : "");
const need = (a: Args, k: string) => {
  const v = str(a, k);
  if (!v) throw new BookingError(`Missing ${k}.`);
  return v;
};
const phoneArg = (a: Args) => {
  const d = digits(need(a, "phone"));
  if (d.length !== 10) throw new BookingError("I need a 10 digit phone number.");
  return `+1${d}`;
};

function find<T extends { id: string; name: string }>(list: T[], query: string, what: string): T {
  const q = query.toLowerCase();
  const exact = list.find((x) => x.id === q || x.name.toLowerCase() === q);
  const partial = list.filter((x) => x.name.toLowerCase().includes(q));
  if (exact) return exact;
  if (partial.length === 1) return partial[0];
  throw new BookingError(`I couldn't match that ${what}. Options: ${list.map((x) => x.name).join(", ")}.`);
}

const clientByPhone = (db: DB, phone: string) => db.clients.filter((c) => digits(c.phone) === digits(phone));
const say = (iso: string, loc: Location) => `${fmtDay(iso, loc.timezone)} at ${fmtTime(iso, loc.timezone)}`;

/** An appointment may only be changed by someone calling with the phone number on it. */
function ownAppointment(db: DB, a: Args) {
  const appt = db.appointments.find((x) => x.id === need(a, "appointment_id"));
  if (!appt || !clientByPhone(db, phoneArg(a)).some((c) => c.id === appt.clientId))
    throw new BookingError("I couldn't find that appointment for this phone number.");
  return appt;
}

export async function runTool(name: string, args: Args): Promise<Record<string, unknown>> {
  try {
    return { ok: true, ...(await run(name, args)) };
  } catch (e) {
    if (e instanceof BookingError) return { ok: false, error: e.message };
    console.error("voice tool failed", name, e);
    return { ok: false, error: "Something went wrong. Offer to have someone call back." };
  }
}

async function run(name: string, a: Args): Promise<Record<string, unknown>> {
  switch (name) {
    case "list_locations": {
      const db = await readDB();
      return { locations: db.locations.map((l) => ({ name: l.name, city: l.city, phone: l.phone, hours: `Mon-Sat ${l.openHour}:00-${l.closeHour}:00`, today: parts(new Date(), l.timezone).date })) };
    }
    case "list_services": {
      const db = await readDB();
      return { services: db.services.filter((s) => !s.retired).map((s) => ({ name: s.name, minutes: s.minutes, startingPrice: s.price })) };
    }
    case "check_availability": {
      const db = await readDB();
      const loc = find(db.locations, need(a, "location"), "location");
      const service = find(db.services, need(a, "service"), "service");
      let date = need(a, "date");
      if (!isDate(date)) throw new BookingError("Date must be YYYY-MM-DD.");
      let slots = availability(db, loc, service, date);
      for (let i = 0; !slots.length && i < 7; i++) slots = availability(db, loc, service, (date = addDays(date, 1)));
      return { location: loc.name, service: service.name, date, slots: slots.slice(0, 8).map((s) => ({ start: s.start, spoken: say(s.start, loc) })) };
    }
    case "lookup_client": {
      const db = await readDB();
      const matches = clientByPhone(db, phoneArg(a));
      if (!matches.length) return { found: false };
      const ids = new Set(matches.map((c) => c.id));
      const upcoming = db.appointments
        .filter((x) => ids.has(x.clientId) && (x.status === "booked" || x.status === "confirmed") && Date.parse(x.start) > Date.now())
        .sort((x, y) => x.start.localeCompare(y.start))
        .map((x) => {
          const loc = db.locations.find((l) => l.id === x.locationId)!;
          return { appointment_id: x.id, service: db.services.find((s) => s.id === x.serviceId)!.name, location: loc.name, start: x.start, spoken: say(x.start, loc) };
        });
      // Deliberately minimal: no notes, history or email over the phone.
      return { found: true, firstName: matches[0].name.split(" ")[0], upcoming };
    }
    case "book_appointment": {
      const phone = phoneArg(a), fullName = need(a, "name");
      return mutate((db) => {
        const loc = find(db.locations, need(a, "location"), "location");
        const service = find(db.services, need(a, "service"), "service");
        let client = clientByPhone(db, phone).find((c) => c.name.toLowerCase() === fullName.toLowerCase());
        const isNew = !client;
        client ??= newClient(fullName, phone, loc.id);
        const appt = book(db, { locationId: loc.id, serviceId: service.id, clientId: client.id, start: need(a, "start"), channel: "voice_agent" });
        if (isNew) db.clients.push(client);
        emit(db, "booking_created", { phone, name: client.name, locationId: loc.id, start: appt.start, key: appt.id });
        for (const lead of db.leads) if (digits(lead.phone) === digits(phone) && lead.stage !== "won") Object.assign(lead, { stage: "consult_booked", clientId: client.id });
        db.audit.push({ at: new Date().toISOString(), who: "voice_agent", what: `booked ${appt.id}` });
        return { appointment_id: appt.id, confirmation: `${service.name} at ${loc.name}, ${say(appt.start, loc)}` };
      });
    }
    case "reschedule_appointment":
      return mutate((db) => {
        const appt = reschedule(db, ownAppointment(db, a), need(a, "start"));
        db.audit.push({ at: new Date().toISOString(), who: "voice_agent", what: `rescheduled ${appt.id}` });
        return { appointment_id: appt.id, confirmation: say(appt.start, db.locations.find((l) => l.id === appt.locationId)!) };
      });
    case "cancel_appointment":
      return mutate((db) => {
        const appt = ownAppointment(db, a);
        if (appt.status !== "booked" && appt.status !== "confirmed") throw new BookingError("That appointment can no longer be cancelled.");
        appt.status = "cancelled";
        db.audit.push({ at: new Date().toISOString(), who: "voice_agent", what: `cancelled ${appt.id}` });
        return { cancelled: true };
      });
    case "send_deposit_link": {
      if (str(a, "caller_agreed_to_text").toLowerCase() !== "yes") throw new BookingError("Ask the caller if we may text them the link first.");
      const cfg = stripe(), origin = publicUrl();
      const unavailable = "I can't send a payment link right now. Offer to have someone call back.";
      if (!cfg?.deposit || !origin) throw new BookingError(unavailable);
      const db = await readDB();
      const appt = ownAppointment(db, a);
      if (appt.status !== "booked" && appt.status !== "confirmed") throw new BookingError("That appointment is not open for a deposit.");
      if (appt.deposit?.status === "paid") return { already_paid: true };
      const client = db.clients.find((c) => c.id === appt.clientId)!;
      const service = db.services.find((s) => s.id === appt.serviceId)!;
      const checkout = await depositCheckout({ appointmentId: appt.id, label: service.name, origin, phone: client.phone });
      if (!checkout) throw new BookingError(unavailable);
      await mutate((db) => {
        const x = db.appointments.find((y) => y.id === appt.id)!;
        if (x.deposit?.status === "paid") return;
        x.deposit = { amount: checkout.amount, status: "requested" };
        db.clients.find((c) => c.id === client.id)!.smsConsent = true;
        const id = `msg_deposit_${appt.id}`; // one text per appointment
        if (!db.messages.some((m) => m.id === id))
          db.messages.push({ id, phone: client.phone, name: client.name, locationId: appt.locationId, channel: "sms", direction: "out", status: "queued", at: new Date().toISOString(),
            body: `Here is your secure link for the $${checkout.amount} deposit: ${checkout.url} Reply STOP to opt out.` });
        db.audit.push({ at: new Date().toISOString(), who: "voice_agent", what: `deposit_link ${appt.id}` });
      });
      await deliver();
      return { amount: checkout.amount, message: "The link is on its way by text." };
    }
    case "capture_lead": {
      const phone = phoneArg(a), who = need(a, "name");
      return mutate((db) => {
        const loc = find(db.locations, need(a, "location"), "location");
        const existing = db.leads.find((l) => digits(l.phone) === digits(phone) && l.stage !== "won" && l.stage !== "lost");
        if (existing) return { lead_id: existing.id };
        const interest = str(a, "interest") || "General inquiry";
        const price = db.services.find((s) => interest.toLowerCase().includes(s.name.toLowerCase().split(" ")[0]))?.price ?? 300;
        const lead = { id: newId("ld"), name: who, phone, locationId: loc.id, source: "Phone (voice agent)", interest, stage: "new" as const, value: price * 3, createdAt: new Date().toISOString() };
        db.leads.push(lead);
        emit(db, "lead_created", { phone, name: who, locationId: loc.id, key: lead.id });
        return { lead_id: lead.id };
      });
    }
    case "request_callback": {
      const phone = phoneArg(a), reason = need(a, "reason");
      return mutate((db) => {
        const loc = str(a, "location") ? find(db.locations, str(a, "location"), "location") : db.locations.find((l) => l.id === clientByPhone(db, phone)[0]?.locationId);
        const title = `Call back ${str(a, "name") || phone}: ${reason}`;
        const existing = db.tasks.find((t) => !t.done && t.phone === phone && t.title === title);
        const task = existing ?? { id: newId("tk"), title, phone, locationId: loc?.id, due: new Date().toISOString(), done: false, source: "voice_agent" as const };
        if (!existing) db.tasks.push(task);
        return { task_id: task.id, message: "Someone from our team will call you back." };
      });
    }
    default:
      throw new BookingError(`Unknown tool ${name}.`);
  }
}

export const newClient = (name: string, phone: string, locationId: string): Client => ({
  id: newId("cl"), name, phone, email: "", locationId, createdAt: new Date().toISOString(),
  source: "Phone (voice agent)", tags: [], smsConsent: false, notes: [], consents: [],
});

/** End-of-call report from either platform. Safe to receive twice. */
export function logCall(input: {
  externalId: string; phone: string; durationSec: number; summary: string; transcript?: string;
  recordingUrl?: string; startedAt?: string; disposition?: unknown;
}) {
  return mutate((db) => {
    const phone = input.phone || "unknown";
    const client = digits(phone) ? clientByPhone(db, phone)[0] : undefined;
    const since = Date.parse(input.startedAt ?? "") || Date.now() - (input.durationSec + 120) * 1000;
    const task = db.tasks.find((t) => t.phone && digits(t.phone) === digits(phone) && Date.parse(t.due) >= since - 60_000);
    const lead = db.leads.find((l) => digits(l.phone) === digits(phone) && Date.parse(l.createdAt) >= since - 60_000);
    const appt = client && db.appointments.find((x) => x.clientId === client.id && x.channel === "voice_agent" && x.status === "booked");
    const booked = appt && db.audit.some((e) => e.what === `booked ${appt.id}` && Date.parse(e.at) >= since - 60_000);
    const changed = (verb: string) => client && db.audit.some((e) => Date.parse(e.at) >= since - 60_000 && e.what.startsWith(verb) &&
      db.appointments.find((x) => x.id === e.what.split(" ")[1])?.clientId === client.id);
    const outcome: CallOutcome = booked ? "booked" : changed("rescheduled") ? "rescheduled" : changed("cancelled") ? "cancelled"
      : task ? "callback" : lead ? "lead" : input.durationSec < 10 ? "missed" : "info";
    const record = {
      id: newId("call"), externalId: input.externalId, phone, callerName: client?.name ?? lead?.name,
      locationId: task?.locationId ?? lead?.locationId ?? client?.locationId,
      startedAt: input.startedAt ?? new Date(since).toISOString(), durationSec: Math.round(input.durationSec) || 0,
      disposition: DISPOSITIONS.includes(input.disposition as Disposition) ? (input.disposition as Disposition) : undefined,
      outcome, summary: input.summary.slice(0, 2000) || "No summary provided.",
      transcript: input.transcript?.slice(0, 20000),
      recordingUrl: input.recordingUrl?.startsWith("https://") ? input.recordingUrl : undefined,
    };
    const i = db.calls.findIndex((c) => c.externalId === input.externalId && input.externalId);
    // Retell sends call_ended then call_analyzed: update in place, and keep "missed" as missed.
    if (i >= 0) db.calls[i] = { ...record, id: db.calls[i].id, outcome: db.calls[i].outcome === "missed" ? "missed" : outcome };
    else {
      db.calls.push(record);
      if (outcome === "missed" && digits(phone)) emit(db, "missed_call", { phone, name: client?.name ?? phone, locationId: record.locationId, key: record.id });
      if (outcome === "missed" && digits(phone))
        db.tasks.push({ id: newId("tk"), title: `Call back ${client?.name ?? phone} (missed call)`, phone, locationId: record.locationId, due: new Date().toISOString(), done: false, source: "voice_agent" });
    }
    return { callId: record.id, outcome };
  });
}

