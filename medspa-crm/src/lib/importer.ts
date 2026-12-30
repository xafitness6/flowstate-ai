// Brings clients, appointments and packages over from a spa's old booking system.
import { parseCSV } from "./csv";
import { digits } from "./format";
import { newId } from "./store";
import { newClient } from "./voice";
import { addDays, isDate, zoned } from "./time";
import type { DB, Location } from "./types";

export type ImportKind = "clients" | "appointments" | "packages";
export type Report = { error?: string; matched: string[]; ignored: string[]; added: number; already: number; skipped: string[]; newServices: string[] };

// Header names seen across booking tools, lower case with punctuation removed.
const FIELDS: Record<string, string[]> = {
  first: ["first name", "firstname", "client first name"], last: ["last name", "lastname", "client last name", "surname"],
  name: ["name", "client", "client name", "customer", "customer name", "full name", "guest name"],
  phone: ["phone", "mobile", "mobile phone", "phone number", "cell", "client phone", "mobile number"],
  email: ["email", "email address", "client email"], sms: ["sms consent", "sms opt in", "text consent", "marketing sms", "accepts sms"],
  location: ["location", "location name", "clinic", "center"], service: ["service", "service name", "treatment", "appointment type"],
  provider: ["provider", "staff", "staff member", "employee", "practitioner", "therapist"],
  date: ["date", "appointment date", "start date"], time: ["time", "start time", "appointment time"],
  start: ["start", "starts at", "start date time", "appointment start"], minutes: ["duration", "duration minutes", "minutes", "length"],
  price: ["price", "amount", "service price", "total"], status: ["status", "appointment status"],
  sessions: ["sessions", "total sessions", "quantity"], used: ["used", "sessions used", "redeemed"], paid: ["paid", "amount paid"], expires: ["expires", "expiry", "expiration date"],
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const toDate = (s: string) => {
  const v = s.trim();
  const us = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const iso = us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : v.slice(0, 10);
  return isDate(iso) ? iso : null;
};
export const toMinutes = (s: string) => {
  const m = s.trim().match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?m?\.?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  return h < 24 && Number(m[2]) < 60 ? h * 60 + Number(m[2]) : null;
};
const money = (s: string) => { const n = Number(s.replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? n : 0; };

export const MAX_ROWS = 5000;

/** Mutates `db`. Run it on a throwaway copy to preview. */
export function importCSV(db: DB, kind: ImportKind, text: string, fallback: Location, now = new Date()): Report {
  const report: Report = { matched: [], ignored: [], added: 0, already: 0, skipped: [], newServices: [] };
  const [head, ...rows] = parseCSV(text);
  if (!head || !rows.length) return { ...report, error: "The file has no rows." };
  if (rows.length > MAX_ROWS) return { ...report, error: `This demo takes up to ${MAX_ROWS} rows at a time. The file has ${rows.length}.` };
  const col: Record<string, number> = {};
  head.forEach((h, i) => {
    const field = Object.keys(FIELDS).find((k) => !(k in col) && FIELDS[k].includes(norm(h)));
    if (field) { col[field] = i; report.matched.push(`${h.trim()} as ${field}`); } else report.ignored.push(h.trim());
  });
  const has = (f: string) => f in col;
  const need = kind === "clients" ? [] : kind === "appointments" ? ["service", "provider"] : ["service", "sessions"];
  const missing = need.filter((f) => !has(f));
  if (!has("phone")) missing.unshift("phone");
  if (!has("name") && !has("first")) missing.unshift("name");
  if (kind === "appointments" && !has("start") && !(has("date") && has("time"))) missing.push("start (or date and time)");
  if (missing.length) return { ...report, error: `No column found for: ${missing.join(", ")}.` };

  const byKey = new Map(db.clients.map((c) => [`${digits(c.phone)}|${c.name.toLowerCase()}`, c]));
  const booked = new Set(db.appointments.map((a) => `${a.clientId}|${a.start}`));

  rows.forEach((r, i) => {
    const get = (f: string) => (f in col ? (r[col[f]] ?? "").trim() : "");
    const skip = (why: string) => void report.skipped.push(`Row ${i + 2}: ${why}`);
    const name = (get("name") || `${get("first")} ${get("last")}`).trim().slice(0, 100), ten = digits(get("phone"));
    if (!name || ten.length !== 10) return skip("needs a name and a 10 digit phone");
    const loc = get("location") ? db.locations.find((l) => norm(l.name) === norm(get("location"))) : fallback;
    if (!loc) return skip(`unknown location "${get("location")}"`);

    const service = kind === "clients" ? undefined : db.services.find((s) => norm(s.name) === norm(get("service")));
    if (kind !== "clients" && !get("service")) return skip("no service");
    const provider = kind === "appointments" ? db.staff.find((s) => s.role === "provider" && norm(s.name) === norm(get("provider")) && s.locationIds.includes(loc.id)) : undefined;
    if (kind === "appointments" && !provider) return skip(`add "${get("provider")}" to the ${loc.name} team first`);
    let date: string | null = null, mins: number | null = null;
    if (kind === "appointments") {
      const [d, ...t] = (get("start") || `${get("date")} ${get("time")}`).split(/[ T]+/);
      date = toDate(d ?? ""); mins = toMinutes(t.join(" "));
      if (!date || mins === null) return skip("date or time not understood");
    }
    const sessions = Number(get("sessions"));
    if (kind === "packages" && !(Number.isInteger(sessions) && sessions > 0)) return skip("sessions must be a whole number");

    const key = `${ten}|${name.toLowerCase()}`;
    let client = byKey.get(key);
    if (!client) {
      // Consent to texts is only taken from the old system when it clearly says yes.
      client = { ...newClient(name, `+1${ten}`, loc.id), email: get("email").slice(0, 200), source: "Imported", smsConsent: /^(y|yes|true|1|subscribed|opted in)$/i.test(get("sms")) };
      db.clients.push(client);
      byKey.set(key, client);
      if (kind === "clients") report.added++;
    } else if (kind === "clients") report.already++;
    if (kind === "clients") return;

    const svc = service ?? (() => {
      const made = { id: newId("svc"), name: get("service").slice(0, 80), category: "Imported", minutes: Number(get("minutes")) || 60, price: money(get("price")) };
      db.services.push(made);
      report.newServices.push(made.name);
      return made;
    })();

    if (kind === "packages") {
      const expires = toDate(get("expires")) ?? addDays(now.toISOString().slice(0, 10), 365);
      if (db.packages.some((p) => p.clientId === client.id && p.serviceId === svc.id && p.sessions === sessions && p.expires === expires)) return void report.already++;
      db.packages.push({ id: newId("pk"), clientId: client.id, locationId: loc.id, serviceId: svc.id, sessions, used: Math.min(sessions, Number(get("used")) || 0), paid: money(get("paid")), at: now.toISOString(), expires });
      report.added++;
      return;
    }
    const start = zoned(date!, Math.floor(mins! / 60), mins! % 60, loc.timezone).toISOString();
    if (booked.has(`${client.id}|${start}`)) return void report.already++;
    const raw = norm(get("status"));
    const past = Date.parse(start) < now.getTime();
    const status = /cancel/.test(raw) ? "cancelled" : /no show/.test(raw) ? "no_show" : past ? "completed" : /confirm/.test(raw) ? "confirmed" : "booked";
    // Kept exactly as the old system had it, even if it overlaps. The schedule then flags it.
    db.appointments.push({ id: newId("ap"), locationId: loc.id, clientId: client.id, providerId: provider!.id, serviceId: svc.id, start,
      minutes: Number(get("minutes")) || svc.minutes, price: get("price") ? money(get("price")) : svc.price, status, channel: "front_desk" });
    booked.add(`${client.id}|${start}`);
    report.added++;
  });
  report.newServices = [...new Set(report.newServices)];
  return report;
}
