// Fictional products, purchases, orders and packages so every new screen has something real to show.
import type { Chart, DB, Order, Package, Product } from "./types";
import { DAY, addDays } from "./time";
import { needsOrder } from "./clinical";

const RETAIL: [string, string, number, number, string][] = [
  ["Vitamin C serum", "bottles", 92, 182, "SkinCeuticals"], ["Mineral sunscreen SPF 50", "tubes", 24, 52, "EltaMD"],
  ["Retinol 0.5 cream", "tubes", 41, 92, "ZO Skin Health"], ["Gentle cleanser", "bottles", 17, 42, "Alastin"],
];

export function upgrade(db: DB, now = new Date()): DB {
  db.timeOff ??= [];
  db.waitlist ??= [];
  if (db.products?.length) return db;
  let s = 7;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const today = now.toISOString().slice(0, 10), since = addDays(today, -30), t = now.getTime();
  const sellable: Record<string, [number, string]> = { Botox: [13, "Allergan"], Dysport: [4.5, "Galderma"], "Hyaluronic filler": [750, "Galderma"], "HydraFacial tips": [0, "BeautyHealth"], "Numbing cream": [0, "McKesson"] };

  const products: Product[] = [];
  for (const i of db.inventory) {
    if (products.some((p) => p.name === i.name)) continue;
    const [price, vendor] = sellable[i.name] ?? [0, "Vendor"];
    products.push({ id: `pr_${products.length + 1}`, name: i.name, kind: /botox|dysport|filler/i.test(i.name) ? "injectable" : "consumable", unit: i.unit, cost: i.unitCost, price, vendor });
  }
  for (const [name, unit, cost, price, vendor] of RETAIL) {
    products.push({ id: `pr_${products.length + 1}`, name, kind: "retail", unit, cost, price, vendor });
    for (const [i, l] of db.locations.entries())
      db.inventory.push({ id: `inv_r${products.length}_${i}`, locationId: l.id, name, unit, unitCost: cost, reorderAt: 6, onHand: 8 + Math.floor(rnd() * 24), expires: addDays(today, 200 + Math.floor(rnd() * 300)) });
  }
  const byName = (n: string) => products.find((p) => p.name === n)!;

  Object.assign(db, { products, purchases: [], movements: [], openings: [], charts: [], orders: [], screenings: [], packages: [] });

  // Charts for the last 30 days of injectable visits.
  const service = new Map(db.services.map((x) => [x.id, x]));
  const orders = new Map<string, Order>();
  const order = (clientId: string, serviceId: string, locationId: string, at: number) => {
    const key = `${clientId}|${serviceId}`;
    if (orders.has(key)) return;
    const np = db.staff.find((p) => p.locationIds.includes(locationId) && p.title.includes("NP"));
    orders.set(key, { id: `or_${orders.size + 1}`, clientId, locationId, services: [serviceId], assessedBy: np?.name ?? "NP",
      at: new Date(at - DAY).toISOString(), validUntil: addDays(new Date(at).toISOString().slice(0, 10), 180), plan: "[Demo] Assessed; suitable for treatment." });
  };
  for (const a of db.appointments) {
    const svc = service.get(a.serviceId)!, at = Date.parse(a.start);
    if (a.status === "completed" && at > t - 30 * DAY && at < t && svc.category === "Injectables") {
      const filler = /filler/i.test(svc.name);
      const product = byName(filler ? "Hyaluronic filler" : rnd() < 0.75 ? "Botox" : "Dysport");
      const qty = filler ? (rnd() < 0.7 ? 1 : 2) : product.name === "Botox" ? 20 + Math.floor(rnd() * 5) * 4 : 50 + Math.floor(rnd() * 4) * 10;
      const chart: Chart = { id: `ch_${db.charts.length + 1}`, appointmentId: a.id, clientId: a.clientId, locationId: a.locationId, providerId: a.providerId, at: a.start,
        productId: product.id, lot: `LOT-${product.id.toUpperCase()}-A`, qty, areas: [{ area: filler ? "Lips" : "Glabella", units: qty }], note: "[Demo]", photoIds: [] };
      db.charts.push(chart);
      order(a.clientId, a.serviceId, a.locationId, at);
    }
    // Most upcoming injectable and microneedling visits already have an order; some are left for the clinic board.
    if ((a.status === "booked" || a.status === "confirmed") && needsOrder(svc) && at > t - DAY && rnd() < 0.8) order(a.clientId, a.serviceId, a.locationId, Math.min(at, t));
  }
  db.orders = [...orders.values()];

  // Purchases and counts. A few locations are deliberately short so the gap report has a story.
  const short: Record<string, number> = { "3|Botox": 64, "5|Hyaluronic filler": 3, "1|Vitamin C serum": 4 };
  for (const item of db.inventory) {
    const p = byName(item.name), li = db.locations.findIndex((l) => l.id === item.locationId);
    let used = db.charts.filter((c) => c.locationId === item.locationId && c.productId === p.id).reduce((a, c) => a + c.qty, 0);
    const move = (kind: "sale" | "waste" | "use", qty: number, days: number) => db.movements.push({ id: `mv_${db.movements.length + 1}`, date: addDays(today, -days), locationId: item.locationId, productId: p.id, qty, kind, price: kind === "sale" ? p.price : undefined });
    let sold = 0, wasted = 0;
    if (p.kind === "retail") for (let d = 28; d > 0; d -= 2 + Math.floor(rnd() * 4)) { const q = 1 + Math.floor(rnd() * 2); sold += q; move("sale", q, d); }
    else if (p.kind === "consumable") { const q = 8 + Math.floor(rnd() * 20); used += q; move("use", q, 10); }
    else if (p.unit === "units") { wasted = 4 + Math.floor(rnd() * 14); move("waste", wasted, 6); }
    const gap = short[`${li}|${p.name}`] ?? 0;
    const need = used + sold + wasted + gap;
    const bought = Math.ceil(need * 0.7);
    if (bought) db.purchases.push({ id: `pu_${db.purchases.length + 1}`, date: addDays(today, -18), locationId: item.locationId, productId: p.id, qty: bought, unitCost: p.cost, lot: `LOT-${p.id.toUpperCase()}-A`, expires: item.expires, vendor: p.vendor });
    db.openings.push({ locationId: item.locationId, productId: p.id, date: since, qty: item.onHand + need - bought });
  }

  const sellableServices = db.services.filter((x) => /laser|ipl|hydrafacial|microneedling/i.test(x.name));
  db.packages = Array.from({ length: 90 }, (_, i): Package => {
    const c = db.clients[Math.floor(rnd() * db.clients.length)], svc = sellableServices[i % sellableServices.length];
    const sessions = rnd() < 0.6 ? 3 : 6, days = Math.floor(rnd() * 340);
    return { id: `pk_${i + 1}`, clientId: c.id, locationId: c.locationId, serviceId: svc.id, sessions, used: Math.floor(rnd() * sessions), paid: Math.round(svc.price * sessions * 0.85),
      at: new Date(t - days * DAY).toISOString(), expires: addDays(today, 365 - days) };
  });
  return db;
}
