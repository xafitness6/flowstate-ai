// Booking rules shared by the staff UI and the voice agent, so neither can double-book.
import type { Appointment, DB, Location, Service, Staff } from "./types";
import { isDate, parts, weekday, zoned } from "./time";
import { newId } from "./store";

export class BookingError extends Error {}

export function providersFor(db: DB, locationId: string, service: Service): Staff[] {
  return db.staff.filter((p) =>
    p.active && p.role === "provider" && p.locationIds.includes(locationId) &&
    (!p.licenseExpires || p.licenseExpires >= new Date().toISOString().slice(0, 10)) &&
    !(service.category === "Injectables" && p.title.includes("Esthetician")));
}

const bufferOf = (db: DB, serviceId: string) => db.services.find((s) => s.id === serviceId)?.buffer ?? 0;
const live = (a: Appointment) => a.status !== "cancelled";

/** Is this person rostered for the whole visit? `mins` is minutes after midnight where they work. */
export function working(db: DB, p: Staff, date: string, mins: number, minutes: number) {
  if (db.timeOff.some((o) => o.staffId === p.id && o.from <= date && o.to >= date)) return false;
  return !p.shift || (p.shift.days.includes(weekday(date)) && mins >= p.shift.start && mins + minutes <= p.shift.end);
}

/** Free means no overlap, counting each visit's clean-up time, and a room to do it in. */
function isFree(db: DB, loc: Location, service: Service, p: Staff, start: number, ignoreId?: string) {
  const local = parts(new Date(start), loc.timezone);
  if (!working(db, p, local.date, local.hour * 60 + local.minute, service.minutes)) return false;
  const end = start + (service.minutes + (service.buffer ?? 0)) * 60_000;
  const overlaps = (a: Appointment) => {
    const s = Date.parse(a.start);
    return a.id !== ignoreId && live(a) && s < end && s + (a.minutes + bufferOf(db, a.serviceId)) * 60_000 > start;
  };
  if (db.appointments.some((a) => a.providerId === p.id && overlaps(a))) return false;
  return !loc.rooms || db.appointments.filter((a) => a.locationId === loc.id && overlaps(a)).length < loc.rooms;
}

export function availability(db: DB, loc: Location, service: Service, date: string) {
  if (!isDate(date) || !loc.openDays.includes(weekday(date))) return [];
  const slots: { start: string; providerId: string }[] = [];
  const providers = providersFor(db, loc.id, service);
  for (let m = loc.openHour * 60; m + service.minutes <= loc.closeHour * 60; m += 30) {
    const start = zoned(date, Math.floor(m / 60), m % 60, loc.timezone);
    if (start.getTime() <= Date.now()) continue;
    const p = providers.find((x) => isFree(db, loc, service, x, start.getTime()));
    if (p) slots.push({ start: start.toISOString(), providerId: p.id });
  }
  return slots;
}

/** Returns a free provider for this exact start time, or throws with a reason a caller can hear. */
function assign(db: DB, loc: Location, service: Service, start: string, preferred?: string, ignoreId?: string) {
  const t = Date.parse(start);
  if (Number.isNaN(t)) throw new BookingError("That time is not valid.");
  if (t <= Date.now()) throw new BookingError("That time has already passed.");
  const p = parts(new Date(t), loc.timezone);
  const mins = p.hour * 60 + p.minute;
  if (!loc.openDays.includes(weekday(p.date)) || mins < loc.openHour * 60 || mins + service.minutes > loc.closeHour * 60)
    throw new BookingError("That time is outside business hours.");
  const eligible = providersFor(db, loc.id, service).filter((x) => !preferred || x.id === preferred);
  const provider = eligible.find((x) => isFree(db, loc, service, x, t, ignoreId));
  if (!provider) throw new BookingError("That time is no longer available.");
  return { provider, iso: new Date(t).toISOString() };
}

export function book(db: DB, input: {
  locationId: string; serviceId: string; clientId: string; start: string; providerId?: string;
  channel: Appointment["channel"];
}): Appointment {
  const loc = db.locations.find((l) => l.id === input.locationId);
  const service = db.services.find((s) => s.id === input.serviceId);
  if (!loc || !service || service.retired) throw new BookingError("Unknown location or service.");
  const iso = new Date(Date.parse(input.start) || 0).toISOString();
  const same = db.appointments.find((a) =>
    a.clientId === input.clientId && a.serviceId === service.id && a.locationId === loc.id &&
    a.start === iso && (a.status === "booked" || a.status === "confirmed"));
  if (same) return same; // voice platforms retry; do not create a duplicate
  const { provider, iso: start } = assign(db, loc, service, input.start, input.providerId);
  const appt: Appointment = {
    id: newId("ap"), locationId: loc.id, clientId: input.clientId, providerId: provider.id, serviceId: service.id,
    start, minutes: service.minutes, price: service.price, status: "booked", channel: input.channel,
  };
  db.appointments.push(appt);
  return appt;
}

export function reschedule(db: DB, appt: Appointment, start: string, providerId?: string) {
  if (appt.status !== "booked" && appt.status !== "confirmed") throw new BookingError("That appointment can no longer be moved.");
  const loc = db.locations.find((l) => l.id === appt.locationId)!;
  const service = db.services.find((s) => s.id === appt.serviceId)!;
  const { provider, iso } = assign(db, loc, service, start, providerId, appt.id);
  Object.assign(appt, { start: iso, providerId: provider.id, status: "booked" });
  return appt;
}

/** Things on the calendar a person should fix: double bookings, visits outside a shift, too few rooms. */
export function conflicts(db: DB, loc: Location, from: string, to: string) {
  const out: { appointmentId: string; date: string; problem: string }[] = [];
  const list = db.appointments.filter((a) => a.locationId === loc.id && (a.status === "booked" || a.status === "confirmed"))
    .map((a) => ({ a, at: parts(a.start, loc.timezone), s: Date.parse(a.start) }))
    .filter((x) => x.at.date >= from && x.at.date <= to).sort((x, y) => x.s - y.s);
  const staff = new Map(db.staff.map((s) => [s.id, s]));
  for (const [i, x] of list.entries()) {
    const person = staff.get(x.a.providerId), end = x.s + x.a.minutes * 60_000;
    const add = (problem: string) => out.push({ appointmentId: x.a.id, date: x.at.date, problem });
    if (!person?.active) add("Provider is no longer active");
    else if (!working(db, person, x.at.date, x.at.hour * 60 + x.at.minute, x.a.minutes)) add(`${person.name} is off or outside their shift`);
    if (list.slice(0, i).some((y) => y.a.providerId === x.a.providerId && y.s + y.a.minutes * 60_000 > x.s)) add(`${person?.name ?? "Provider"} is double booked`);
    if (loc.rooms && list.filter((y) => y.s < end && y.s + y.a.minutes * 60_000 > x.s).length > loc.rooms) add("More visits than rooms");
  }
  return out;
}
