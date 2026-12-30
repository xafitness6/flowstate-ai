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

function isFree(db: DB, providerId: string, start: number, minutes: number, ignoreId?: string) {
  const end = start + minutes * 60_000;
  return !db.appointments.some((a) => {
    if (a.providerId !== providerId || a.id === ignoreId || a.status === "cancelled") return false;
    const s = Date.parse(a.start);
    return s < end && s + a.minutes * 60_000 > start;
  });
}

export function availability(db: DB, loc: Location, service: Service, date: string) {
  if (!isDate(date) || !loc.openDays.includes(weekday(date))) return [];
  const slots: { start: string; providerId: string }[] = [];
  const providers = providersFor(db, loc.id, service);
  for (let m = loc.openHour * 60; m + service.minutes <= loc.closeHour * 60; m += 30) {
    const start = zoned(date, Math.floor(m / 60), m % 60, loc.timezone);
    if (start.getTime() <= Date.now()) continue;
    const p = providers.find((x) => isFree(db, x.id, start.getTime(), service.minutes));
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
  const provider = eligible.find((x) => isFree(db, x.id, t, service.minutes, ignoreId));
  if (!provider) throw new BookingError("That time is no longer available.");
  return { provider, iso: new Date(t).toISOString() };
}

export function book(db: DB, input: {
  locationId: string; serviceId: string; clientId: string; start: string; providerId?: string;
  channel: Appointment["channel"];
}): Appointment {
  const loc = db.locations.find((l) => l.id === input.locationId);
  const service = db.services.find((s) => s.id === input.serviceId);
  if (!loc || !service) throw new BookingError("Unknown location or service.");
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
