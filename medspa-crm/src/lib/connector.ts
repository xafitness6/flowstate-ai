// Keeps the CRM matched to a system the spa wants to keep. That system wins: we copy it,
// read our copy back to check it, and report anything that does not match.
import { digits } from "./format";
import { newId } from "./store";
import { newClient } from "./voice";
import type { Appointment, ApptStatus, DB, SyncReport } from "./types";

type Row = Record<string, unknown>;
export type Feed = {
  source: string;
  clients?: Row[];
  appointments?: Row[];
  /** Set when `appointments` is everything the source holds between these instants. */
  window?: { from: string; to: string };
};

const STATUSES: ApptStatus[] = ["booked", "confirmed", "completed", "no_show", "cancelled"];
const text = (v: unknown, max = 200) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const MAX_RECORDS = 5000;

/** What a record should look like here, or why it cannot be taken. */
function wantClient(db: DB, r: Row) {
  const name = text(r.name, 100), ten = digits(text(r.phone));
  const loc = db.locations.find((l) => same(l.name, text(r.location)) || l.id === r.location);
  if (!text(r.id)) return "client with no id";
  if (!name || ten.length !== 10) return `client ${text(r.id)}: needs a name and a 10 digit phone`;
  if (!loc) return `client ${text(r.id)}: unknown location "${text(r.location)}"`;
  return { name, phone: `+1${ten}`, email: text(r.email), locationId: loc.id, smsConsent: r.smsConsent === true };
}

function wantAppt(db: DB, source: string, r: Row) {
  const id = text(r.id), loc = db.locations.find((l) => same(l.name, text(r.location)) || l.id === r.location);
  if (!id) return "appointment with no id";
  const bad = (why: string) => `appointment ${id}: ${why}`;
  if (!loc) return bad(`unknown location "${text(r.location)}"`);
  const client = db.clients.find((c) => c.ext === `${source}:${text(r.clientId)}`);
  if (!client) return bad(`client ${text(r.clientId)} has not been sent`);
  const service = db.services.find((s) => same(s.name, text(r.service)));
  if (!service) return bad(`add the service "${text(r.service)}" to the menu first`);
  const provider = db.staff.find((s) => s.role === "provider" && same(s.name, text(r.provider)) && s.locationIds.includes(loc.id));
  if (!provider) return bad(`add "${text(r.provider)}" to the ${loc.name} team first`);
  const start = Date.parse(text(r.start));
  // An instant with no offset would land at the wrong hour, so it is refused.
  if (!Number.isFinite(start) || !/(z|[+-]\d\d:?\d\d)$/i.test(text(r.start))) return bad("start must be a date and time with a UTC offset");
  const status = text(r.status) as ApptStatus;
  if (!STATUSES.includes(status)) return bad(`status must be one of ${STATUSES.join(", ")}`);
  const minutes = r.minutes === undefined ? service.minutes : Number(r.minutes), price = r.price === undefined ? service.price : Number(r.price);
  if (!(minutes > 0 && minutes <= 600) || !(price >= 0)) return bad("bad length or price");
  return { locationId: loc.id, clientId: client.id, providerId: provider.id, serviceId: service.id, start: new Date(start).toISOString(), minutes, price, status };
}

const differs = (have: object, want: object) => Object.entries(want).filter(([k, v]) => (have as Row)[k] !== v).map(([k]) => k);

export function applyFeed(db: DB, feed: Feed, now = new Date()): SyncReport {
  const source = feed.source;
  const report: SyncReport = { at: now.toISOString(), received: 0, added: 0, updated: 0, unchanged: 0, rejected: [], drift: [], changes: [] };
  const expected: { kind: "client" | "appointment"; ext: string; want: object }[] = [];
  const tally = (ext: string, have: object | undefined, want: object, add: () => void) => {
    if (!have) { add(); report.added++; return; }
    const fields = differs(have, want);
    if (!fields.length) { report.unchanged++; return; }
    report.changes.push(`${ext}: ${fields.join(", ")}`);
    Object.assign(have, want);
    report.updated++;
  };

  for (const r of feed.clients ?? []) {
    report.received++;
    const want = wantClient(db, r);
    if (typeof want === "string") { report.rejected.push(want); continue; }
    const ext = `${source}:${text(r.id)}`;
    // First contact: adopt a client already here with the same phone and name.
    const have = db.clients.find((c) => c.ext === ext) ?? db.clients.find((c) => !c.ext && digits(c.phone) === digits(want.phone) && same(c.name, want.name));
    if (have) have.ext = ext;
    tally(ext, have, want, () => db.clients.push({ ...newClient(want.name, want.phone, want.locationId), ...want, ext, source: "Connector" }));
    expected.push({ kind: "client", ext, want });
  }
  for (const r of feed.appointments ?? []) {
    report.received++;
    const want = wantAppt(db, source, r);
    if (typeof want === "string") { report.rejected.push(want); continue; }
    const ext = `${source}:${text(r.id)}`;
    const have = db.appointments.find((a) => a.ext === ext) ?? db.appointments.find((a) => !a.ext && a.clientId === want.clientId && a.start === want.start && a.serviceId === want.serviceId);
    if (have) have.ext = ext;
    tally(ext, have, want, () => db.appointments.push({ id: newId("ap"), ...want, ext, channel: "front_desk" } as Appointment));
    expected.push({ kind: "appointment", ext, want });
  }

  // Double check: read every record back and compare it with what was sent.
  for (const e of expected) {
    const found = (e.kind === "client" ? db.clients : db.appointments).filter((x) => x.ext === e.ext);
    if (found.length !== 1) report.drift.push(`${e.ext}: found ${found.length} copies`);
    else for (const field of differs(found[0], e.want)) report.drift.push(`${e.ext}: ${field} does not match what was sent`);
  }
  // And look the other way: visits we hold that the source no longer has, or that only exist here.
  const from = Date.parse(feed.window?.from ?? ""), to = Date.parse(feed.window?.to ?? "");
  if (Number.isFinite(from) && Number.isFinite(to)) {
    const sent = new Set((feed.appointments ?? []).map((r) => `${source}:${text(r.id)}`));
    for (const a of db.appointments) {
      const s = Date.parse(a.start);
      if (s < from || s > to || a.status === "cancelled") continue;
      if (a.ext?.startsWith(`${source}:`) && !sent.has(a.ext)) report.drift.push(`${a.ext}: here but no longer in ${source}`);
      else if (!a.ext && a.channel !== "front_desk") report.drift.push(`${a.id}: booked here (${a.channel}) and missing from ${source}`);
    }
  }
  report.rejected = report.rejected.slice(0, 100);
  report.drift = report.drift.slice(0, 100);
  report.changes = report.changes.slice(0, 100);
  (db.feeds ??= {})[source] = report;
  return report;
}

/** Feeds that need a person: something does not match, or nothing has arrived for a day. */
export const feedProblems = (db: DB, now = Date.now()) => Object.entries(db.feeds ?? {}).flatMap(([source, r]) => [
  ...(now - Date.parse(r.at) > 24 * 3600_000 ? [`${source}: nothing received for over a day`] : []),
  ...(r.rejected.length ? [`${source}: ${r.rejected.length} record(s) could not be taken`] : []),
  ...(r.drift.length ? [`${source}: ${r.drift.length} record(s) do not match`] : []),
]);
