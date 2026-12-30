import { needsOrder, orderFor } from "./clinical";
import { isShort, ledger } from "./stock";
import { recall } from "./recall";
import type { Appointment, DB, Location } from "./types";
import { DAY, addDays, parts, weekday } from "./time";
import { money, pct } from "./format";

const sum = (a: Appointment[]) => a.reduce((t, x) => t + x.price, 0);
const upcoming = (a: Appointment) => a.status === "booked" || a.status === "confirmed";

function openDaysBetween(loc: Location, from: string, to: string) {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (loc.openDays.includes(weekday(d))) n++;
  return n;
}

export function locationStats(db: DB, loc: Location, now = new Date()) {
  const t = now.getTime();
  const today = parts(now, loc.timezone).date;
  const monthStart = today.slice(0, 8) + "01";
  const monthEnd = addDays(addDays(monthStart, 32).slice(0, 8) + "01", -1);
  const mine = db.appointments.filter((a) => a.locationId === loc.id);
  const at = (a: Appointment) => Date.parse(a.start);
  const day = new Map(mine.map((a) => [a.id, parts(a.start, loc.timezone).date]));
  const inMonth = mine.filter((a) => day.get(a.id)! >= monthStart && day.get(a.id)! <= monthEnd);
  const mtd = sum(inMonth.filter((a) => a.status === "completed"));
  const onBooks = sum(inMonth.filter((a) => upcoming(a) && at(a) > t));
  // Forecast = collected + still on the books this month, discounted by the no-show rate.
  const last30 = mine.filter((a) => at(a) <= t && at(a) > t - 30 * DAY && a.status !== "cancelled");
  const noShowRate = last30.length ? last30.filter((a) => a.status === "no_show").length / last30.length : 0;
  const forecast = mtd + onBooks * (1 - noShowRate);

  const providers = db.staff.filter((s) => s.active && s.role === "provider" && s.locationIds.includes(loc.id));
  const from = addDays(today, 1), to = addDays(today, 7);
  const nextWeek = mine.filter((a) => upcoming(a) && day.get(a.id)! >= from && day.get(a.id)! <= to);
  const capacityMin = providers.length * (loc.closeHour - loc.openHour) * 60 * openDaysBetween(loc, from, to);
  const bookedMin = nextWeek.reduce((s, a) => s + a.minutes, 0);
  const utilization = capacityMin ? bookedMin / capacityMin : 0;

  const done30 = last30.filter((a) => a.status === "completed");
  const revenue30 = sum(done30);
  const avgTicket = done30.length ? revenue30 / done30.filter((a) => a.price > 0).length : 0;
  const window = mine.filter((a) => a.status === "completed" && at(a) <= t - 30 * DAY && at(a) > t - 90 * DAY);
  const latest = new Map<string, number>();
  for (const a of mine) if (a.status === "completed" || upcoming(a)) latest.set(a.clientId, Math.max(latest.get(a.clientId) ?? 0, at(a)));
  const rebookRate = window.length ? window.filter((a) => latest.get(a.clientId)! > at(a)).length / window.length : 0;
  const members = db.clients.filter((c) => c.locationId === loc.id && c.membership);

  return {
    loc, mtd, forecast, goal: loc.monthlyGoal, attainment: forecast / loc.monthlyGoal, noShowRate, utilization,
    openMinutes: Math.max(0, capacityMin - bookedMin), revenue30, avgTicket, rebookRate,
    booked14: sum(mine.filter((a) => upcoming(a) && at(a) > t && at(a) <= t + 14 * DAY)),
    mrr: members.reduce((s, c) => s + c.membership!.monthly, 0), members: members.length,
    newClients30: db.clients.filter((c) => c.locationId === loc.id && Date.parse(c.createdAt) > t - 30 * DAY).length,
  };
}
export type LocationStats = ReturnType<typeof locationStats>;

export type Decision = {
  severity: "critical" | "warning" | "watch";
  title: string; why: string; action: string; href: string; dollars: number; basis: string; locationId?: string;
};

/** The owner's to-decide list, most urgent first: severity, then dollars at stake. */
export function decisions(db: DB, stats: LocationStats[], now = new Date()): Decision[] {
  const out: Decision[] = [];
  const t = now.getTime();
  const today = now.toISOString().slice(0, 10);
  const appts = db.appointments;

  for (const s of stats) {
    const { loc } = s;
    const q = `?loc=${loc.id}`;
    if (s.attainment < 0.95)
      out.push({
        locationId: loc.id, severity: s.attainment < 0.85 ? "critical" : "warning",
        title: `${loc.name} is pacing to ${pct(s.attainment)} of its monthly goal`,
        why: `Forecast ${money(s.forecast)} against a ${money(s.goal)} goal. Next-week schedule is ${pct(s.utilization)} full.`,
        action: "Review with the spa director: run a fill-the-book offer or adjust staffing.",
        href: `/locations/${loc.id}`, dollars: s.goal - s.forecast, basis: "gap to goal",
      });

    const soon = appts.filter((a) => a.locationId === loc.id && a.status === "booked" && Date.parse(a.start) > t && Date.parse(a.start) < t + 3 * DAY);
    if (s.noShowRate > 0.09)
      out.push({
        locationId: loc.id, severity: "critical",
        title: `${loc.name} no-show rate is ${pct(s.noShowRate)}`,
        why: `${soon.length} appointments in the next 3 days are still unconfirmed.`,
        action: "Have the front desk confirm them today and require card-on-file deposits.",
        href: `/schedule${q}`, dollars: s.revenue30 * s.noShowRate, basis: "lost to no-shows, 30 days",
      });

    const low = db.inventory.filter((i) => i.locationId === loc.id && i.onHand <= i.reorderAt);
    const expiring = db.inventory.filter((i) => i.locationId === loc.id && i.expires && i.expires <= addDays(today, 45));
    if (low.length)
      out.push({
        locationId: loc.id, severity: "warning", title: `${loc.name}: reorder ${low.map((i) => i.name).join(", ")}`,
        why: low.map((i) => `${i.onHand} ${i.unit} on hand, reorder point ${i.reorderAt}`).join("; "),
        action: "Approve a purchase order or transfer from another location.",
        href: `/inventory${q}`, dollars: low.reduce((a, i) => a + i.reorderAt * i.unitCost, 0), basis: "order cost at reorder level",
      });
    if (expiring.length)
      out.push({
        locationId: loc.id, severity: "watch", title: `${loc.name}: ${expiring.map((i) => i.name).join(", ")} expiring within 45 days`,
        why: expiring.map((i) => `${i.onHand} ${i.unit} expire ${i.expires}`).join("; "),
        action: "Schedule a targeted promo or transfer to a busier location.",
        href: `/inventory${q}`, dollars: expiring.reduce((a, i) => a + i.onHand * i.unitCost, 0), basis: "stock at cost",
      });
  }

  const ids = new Set(stats.map((s) => s.loc.id));
  for (const p of db.staff) {
    if (!p.active || !p.licenseExpires || !p.locationIds.some((l) => ids.has(l))) continue;
    if (p.licenseExpires > addDays(today, 60)) continue;
    const booked = appts.filter((a) => a.providerId === p.id && upcoming(a) && Date.parse(a.start) > t);
    out.push({
      locationId: p.locationIds.length === 1 ? p.locationIds[0] : undefined,
      severity: p.licenseExpires <= addDays(today, 30) ? "critical" : "warning",
      title: `${p.name}'s license expires ${p.licenseExpires}`,
      why: `${p.title} with ${booked.length} upcoming appointments.`,
      action: "Confirm renewal is filed; do not let them treat past the expiry date.",
      href: "/team", dollars: sum(booked), basis: "booked revenue with this provider",
    });
  }

  const openTasks = db.tasks.filter((x) => !x.done && x.source === "voice_agent" && x.locationId && ids.has(x.locationId));
  const ticket = stats.reduce((a, s) => a + s.avgTicket, 0) / (stats.length || 1);
  if (openTasks.length)
    out.push({
      severity: "warning", title: `${openTasks.length} callers are still waiting for a call back`,
      why: "Missed calls and callback requests from the voice agent that nobody has closed.",
      action: "Assign them to front desk and clear the list today.",
      href: "/tasks", dollars: openTasks.length * ticket, basis: "if each were one average visit",
    });

  const lastSeen = new Map<string, number>(), hasNext = new Set<string>();
  for (const a of appts) {
    if (a.status === "completed") lastSeen.set(a.clientId, Math.max(lastSeen.get(a.clientId) ?? 0, Date.parse(a.start)));
    if (upcoming(a) && Date.parse(a.start) > t) hasNext.add(a.clientId);
  }
  const lapsed = db.clients.filter((c) =>
    ids.has(c.locationId) && c.tags.includes("VIP") && !hasNext.has(c.id) && lastSeen.has(c.id) && lastSeen.get(c.id)! < t - 90 * DAY);
  if (lapsed.length)
    out.push({
      severity: "warning", title: `${lapsed.length} VIP clients have not visited in 90+ days`,
      why: "They have nothing on the books.", action: "Start a personal win-back outreach this week.",
      href: "/clients?filter=lapsed", dollars: lapsed.length * ticket, basis: "one average visit each",
    });

  const unsigned = appts.filter((a) => {
    const t0 = Date.parse(a.start);
    if (!ids.has(a.locationId) || !upcoming(a) || t0 < t || t0 > t + 7 * DAY) return false;
    const c = db.clients.find((x) => x.id === a.clientId);
    return !c?.consents.includes("Treatment consent");
  });
  if (unsigned.length)
    out.push({
      severity: "warning", title: `${unsigned.length} visits this week are missing a signed treatment consent`,
      why: "Treating without consent on file is a liability.", action: "Collect signatures before these clients are seen.",
      href: "/clients?filter=unsigned", dollars: sum(unsigned), basis: "booked revenue affected",
    });

  const short = ledger(db, ids, now).filter(isShort);
  if (short.length)
    out.push({
      severity: "critical", title: `${short.length} shelves do not add up`,
      why: short.slice(0, 3).map((l) => `${Math.round(-l.gap)} ${l.product.unit} of ${l.product.name} at ${db.locations.find((x) => x.id === l.locationId)!.name}`).join("; "),
      action: "Recount, then check charts and the waste log for that product.",
      href: "/products", dollars: short.reduce((a, l) => a - l.gap * l.product.cost, 0), basis: "missing stock at cost",
    });

  const noOrder = appts.filter((a) => ids.has(a.locationId) && upcoming(a) && Date.parse(a.start) > t && Date.parse(a.start) < t + 7 * DAY &&
    needsOrder(db.services.find((s) => s.id === a.serviceId)) && !orderFor(db, a.clientId, a.serviceId, a.start));
  if (noOrder.length)
    out.push({
      severity: "critical", title: `${noOrder.length} treatments this week have no provider order`,
      why: "They cannot be charted until an NP or physician assesses the client.", action: "Book assessments before the visit day.",
      href: "/clinic", dollars: sum(noOrder), basis: "booked revenue affected",
    });

  const due = recall(db, ids, now);
  if (due.length)
    out.push({
      severity: "watch", title: `${due.length} clients are due to rebook`, why: "Their last treatment has run its course and nothing is booked.",
      action: "Work the rebooking list.", href: "/recall", dollars: due.reduce((a, d) => a + d.price, 0), basis: "one more visit each",
    });

  const rank = { critical: 0, warning: 1, watch: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || b.dollars - a.dollars);
}

export function weeklyRevenue(db: DB, locationIds: Set<string>, weeks = 16, now = new Date()) {
  const end = now.getTime();
  const buckets = Array.from({ length: weeks }, (_, i) => ({ start: end - (weeks - i) * 7 * DAY, value: 0 }));
  for (const a of db.appointments) {
    if (a.status !== "completed" || !locationIds.has(a.locationId)) continue;
    const i = Math.floor((Date.parse(a.start) - buckets[0].start) / (7 * DAY));
    if (i >= 0 && i < weeks) buckets[i].value += a.price;
  }
  return buckets.map((b) => ({
    label: new Date(b.start + DAY).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    value: b.value,
  }));
}

export function breakdown(db: DB, locationIds: Set<string>, now = new Date()) {
  const t = now.getTime();
  const done = db.appointments.filter((a) =>
    a.status === "completed" && locationIds.has(a.locationId) && Date.parse(a.start) > t - 30 * DAY);
  const group = (key: (a: Appointment) => string) => {
    const m = new Map<string, number>();
    for (const a of done) m.set(key(a), (m.get(key(a)) ?? 0) + a.price);
    return [...m].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  };
  const svc = new Map(db.services.map((s) => [s.id, s.name]));
  const staff = new Map(db.staff.map((s) => [s.id, s.name]));
  return {
    services: group((a) => svc.get(a.serviceId)!).filter((x) => x.value > 0),
    providers: group((a) => staff.get(a.providerId)!).slice(0, 8),
  };
}

/** Last 30 days against the 30 before, for the trend arrows. */
export function trend(db: DB, locationIds: Set<string>, now = new Date()) {
  const t = now.getTime();
  const window = (from: number, to: number) => db.appointments.filter((a) =>
    locationIds.has(a.locationId) && Date.parse(a.start) > t - from * DAY && Date.parse(a.start) <= t - to * DAY && a.status !== "cancelled");
  const measure = (list: Appointment[]) => {
    const done = list.filter((a) => a.status === "completed");
    return { revenue: sum(done), visits: done.length, ticket: done.length ? sum(done) / done.length : 0, noShow: list.length ? list.filter((a) => a.status === "no_show").length / list.length : 0 };
  };
  const cur = measure(window(30, 0)), prev = measure(window(60, 30));
  const change = (a: number, b: number) => (b ? (a - b) / b : NaN);
  return { cur, revenue: change(cur.revenue, prev.revenue), visits: change(cur.visits, prev.visits), ticket: change(cur.ticket, prev.ticket), noShow: change(cur.noShow, prev.noShow) };
}
