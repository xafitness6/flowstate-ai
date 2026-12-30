// Product ledger: opening count + bought - used - sold - wasted should equal what is on the shelf.
import type { DB, Product } from "./types";
import { DAY } from "./time";

export type Line = {
  product: Product; locationId: string; since: string; opening: number; bought: number; used: number; sold: number; wasted: number;
  expected: number; counted: number; gap: number; spend: number; revenue: number; daysLeft: number | null; reorderAt: number; expires?: string;
};

const round = (n: number) => Math.round(n * 100) / 100;

export function ledger(db: DB, locationIds: Set<string>, now = new Date()): Line[] {
  const today = now.toISOString().slice(0, 10);
  const lines: Line[] = [];
  for (const item of db.inventory) {
    if (!locationIds.has(item.locationId)) continue;
    const product = db.products.find((p) => p.name === item.name);
    if (!product) continue;
    const open = db.openings.find((o) => o.locationId === item.locationId && o.productId === product.id);
    const since = open?.date ?? today;
    const mine = <T extends { locationId: string; productId: string; date: string }>(list: T[]) =>
      list.filter((x) => x.locationId === item.locationId && x.productId === product.id && x.date >= since);
    const bought = mine(db.purchases), moves = mine(db.movements);
    const charted = db.charts.filter((c) => c.locationId === item.locationId && c.productId === product.id && c.at.slice(0, 10) >= since);
    const total = <T,>(list: T[], f: (x: T) => number) => round(list.reduce((a, x) => a + f(x), 0));
    const of = (kind: string) => total(moves.filter((m) => m.kind === kind), (m) => m.qty);
    const used = round(total(charted, (c) => c.qty) + of("use")), sold = of("sale"), wasted = of("waste");
    const qtyBought = total(bought, (p) => p.qty);
    const expected = round((open?.qty ?? item.onHand) + qtyBought - used - sold - wasted);
    const span = Math.max(1, Math.round((now.getTime() - Date.parse(since)) / DAY));
    const perDay = (used + sold) / span;
    lines.push({
      product, locationId: item.locationId, since, opening: open?.qty ?? item.onHand, bought: qtyBought, used, sold, wasted,
      expected, counted: item.onHand, gap: round(item.onHand - expected),
      spend: total(bought, (p) => p.qty * p.unitCost), revenue: total(moves.filter((m) => m.kind === "sale"), (m) => m.qty * (m.price ?? 0)),
      daysLeft: perDay ? Math.floor(item.onHand / perDay) : null, reorderAt: item.reorderAt, expires: item.expires,
    });
  }
  return lines;
}

/** A shortfall worth a human looking: more than 2% of what should be there, and at least one unit. */
export const isShort = (l: Line) => l.gap <= -Math.max(1, l.expected * 0.02);
