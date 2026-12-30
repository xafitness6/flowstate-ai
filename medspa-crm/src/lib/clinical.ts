// Treatment rules shared by the clinic board, the chart and the dashboard.
import type { Appointment, DB, Order, Screening, Service } from "./types";
import { DAY, parts } from "./time";

/** Services that need a current client-specific order before treatment. */
export const needsOrder = (s?: Service) => !!s && (s.category === "Injectables" || /microneedling|prp|thread/i.test(s.name));

export const SCREEN_QUESTIONS: [string, string][] = [
  ["vaccine", "Vaccine or booster in the last 4 weeks (flu shot: 2 weeks)"],
  ["dental", "Dental work in the last 4 weeks"],
  ["illness", "Fever, cough or flu symptoms in the last 14 days"],
  ["pregnant", "Pregnant or breastfeeding"],
  ["reaction", "Past reaction to an injectable"],
];

export const canOrder = (title: string) => /\b(NP|MD|Physician)\b/.test(title);

export const orderFor = (db: DB, clientId: string, serviceId: string, at: string): Order | undefined => {
  // Compare calendar days where the client is treated, not in UTC.
  return db.orders.find((o) => {
    const day = today(db, o.locationId, new Date(at));
    return o.clientId === clientId && o.services.includes(serviceId) && today(db, o.locationId, new Date(o.at)) <= day && o.validUntil >= day;
  });
};

/** The latest screening for a visit, only if taken within 2 days of it. */
export const screeningFor = (db: DB, a: Appointment): Screening | undefined =>
  db.screenings.filter((s) => s.appointmentId === a.id && Math.abs(Date.parse(a.start) - Date.parse(s.at)) <= 2 * DAY).sort((x, y) => y.at.localeCompare(x.at))[0];

export function readiness(db: DB, a: Appointment) {
  const service = db.services.find((s) => s.id === a.serviceId);
  const order = orderFor(db, a.clientId, a.serviceId, a.start);
  const screen = screeningFor(db, a);
  const problems: string[] = [];
  if (needsOrder(service)) {
    if (!order) problems.push("No current order");
    if (!screen) problems.push("Screening needed");
    else if (screen.flags.length) problems.push("Screening flagged");
  }
  return { service, order, screen, problems };
}

export const today = (db: DB, locationId: string, now = new Date()) =>
  parts(now, db.locations.find((l) => l.id === locationId)?.timezone ?? "America/New_York").date;
