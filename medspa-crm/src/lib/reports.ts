import type { DB, Staff } from "./types";
import { visibleLocations } from "./auth";
import { clientRows } from "./segments";
import { addDays, parts } from "./time";

export function reports(db: DB, user: Staff) {
  const locations = visibleLocations(db, user);
  const ids = new Set(locations.map((l) => l.id));
  const thisMonth = parts(new Date(), "America/New_York").date.slice(0, 7);
  const months = [thisMonth];
  while (months.length < 4) months.unshift(addDays(`${months[0]}-01`, -1).slice(0, 7));
  const done = db.appointments.filter((a) => a.status === "completed" && ids.has(a.locationId));
  const monthly = locations.map((l) => ({
    location: l.name,
    values: months.map((m) => done.filter((a) => a.locationId === l.id && a.start.startsWith(m)).reduce((s, a) => s + a.price, 0)),
  }));
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const providers = db.staff.filter((s) => s.role === "provider" && s.locationIds.some((l) => ids.has(l))).map((p) => {
    const mine = done.filter((a) => a.providerId === p.id && a.start > since);
    const revenue = mine.reduce((s, a) => s + a.price, 0);
    return { name: p.name, title: p.title, location: locations.find((l) => p.locationIds.includes(l.id))?.name ?? "", visits: mine.length, revenue, rate: p.commission ?? 0, commission: revenue * (p.commission ?? 0) };
  }).sort((a, b) => b.revenue - a.revenue);
  const bySource = new Map<string, { clients: number; spend: number }>();
  for (const r of clientRows(db, user)) {
    const x = bySource.get(r.client.source) ?? { clients: 0, spend: 0 };
    x.clients++;
    x.spend += r.spend;
    bySource.set(r.client.source, x);
  }
  const sources = [...bySource].map(([source, x]) => ({ source, ...x, per: x.spend / x.clients })).sort((a, b) => b.spend - a.spend);
  return { months, monthly, providers, sources };
}
