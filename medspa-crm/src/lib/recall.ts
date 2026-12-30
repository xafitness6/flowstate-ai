// Who is due to come back, by how long each treatment lasts.
import type { DB } from "./types";
import { DAY } from "./time";

const INTERVALS: [RegExp, number][] = [
  [/neurotoxin|botox|relaxer/i, 100], [/filler/i, 270], [/laser hair/i, 42], [/ipl/i, 30], [/microneedling/i, 35],
  [/hydrafacial|facial/i, 35], [/peel/i, 35], [/contour/i, 14],
];
export const intervalFor = (name: string) => INTERVALS.find(([re]) => re.test(name))?.[1] ?? null;

export function recall(db: DB, locationIds: Set<string>, now = new Date()) {
  const t = now.getTime();
  const last = new Map<string, { clientId: string; serviceId: string; locationId: string; at: number; price: number }>();
  const booked = new Set<string>();
  for (const a of db.appointments) {
    const key = `${a.clientId}|${a.serviceId}`;
    if ((a.status === "booked" || a.status === "confirmed") && Date.parse(a.start) > t) booked.add(key);
    else if (a.status === "completed" && locationIds.has(a.locationId) && Date.parse(a.start) > (last.get(key)?.at ?? 0))
      last.set(key, { clientId: a.clientId, serviceId: a.serviceId, locationId: a.locationId, at: Date.parse(a.start), price: a.price });
  }
  const services = new Map(db.services.map((s) => [s.id, s.name]));
  return [...last].flatMap(([key, v]) => {
    const days = intervalFor(services.get(v.serviceId) ?? "");
    if (!days || booked.has(key)) return [];
    const due = v.at + days * DAY;
    // Due within two weeks, or overdue by up to two months. Older than that is win-back, not recall.
    return due <= t + 14 * DAY && due >= t - 60 * DAY ? [{ ...v, service: services.get(v.serviceId)!, due, overdue: Math.floor((t - due) / DAY) }] : [];
  }).sort((a, b) => b.price - a.price || b.overdue - a.overdue);
}
