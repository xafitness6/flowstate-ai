// Marketing audiences computed from visit history. Texting is limited to clients who consented.
import type { Client, DB, Staff } from "./types";
import { canSeeLocation } from "./auth";
import { DAY } from "./time";

export const AUDIENCES = [
  { id: "tox_due", name: "Neurotoxin due", hint: "Last Botox/Dysport 90 to 150 days ago, nothing booked",
    draft: "Hi {first}, it's about time for your refresh. We saved a few spots at {location} this week. Reply YES and we'll book you. Reply STOP to opt out." },
  { id: "lapsed", name: "Lapsed 90+ days", hint: "No visit in 90 days, nothing booked",
    draft: "Hi {first}, we miss you at {location}. Come back this month and enjoy a complimentary add-on. Reply STOP to opt out." },
  { id: "vip", name: "VIP clients", hint: "Everyone tagged VIP",
    draft: "{first}, as a VIP you get first access to our new treatment calendar at {location}. Reply STOP to opt out." },
  { id: "nonmember", name: "Membership upsell", hint: "3+ visits, not yet a member",
    draft: "Hi {first}, you visit us often. Our membership could save you money on every visit. Want the details? Reply STOP to opt out." },
] as const;
export type AudienceId = (typeof AUDIENCES)[number]["id"];

export type Row = { client: Client; visits: number; spend: number; lastVisit?: number };

export function clientRows(db: DB, user: Staff) {
  const now = Date.now();
  const info = new Map<string, { visits: number; spend: number; lastVisit?: number; lastTox?: number; next?: number }>();
  const tox = db.services.find((s) => s.name.startsWith("Neurotoxin"))?.id;
  for (const a of db.appointments) {
    const x = info.get(a.clientId) ?? { visits: 0, spend: 0 };
    const t = Date.parse(a.start);
    if (a.status === "completed") {
      x.visits++;
      x.spend += a.price;
      x.lastVisit = Math.max(x.lastVisit ?? 0, t);
      if (a.serviceId === tox) x.lastTox = Math.max(x.lastTox ?? 0, t);
    }
    if ((a.status === "booked" || a.status === "confirmed") && t > now) x.next = Math.min(x.next ?? Infinity, t);
    info.set(a.clientId, x);
  }
  return db.clients.filter((c) => canSeeLocation(user, c.locationId)).map((client) => ({ client, visits: 0, spend: 0, ...info.get(client.id) }));
}

export function audience(db: DB, user: Staff, id: AudienceId, locationId?: string) {
  const now = Date.now();
  const ago = (t?: number) => (t ? (now - t) / DAY : undefined);
  return clientRows(db, user)
    .filter((r) => !locationId || r.client.locationId === locationId)
    .filter((r) => {
      if (id === "vip") return r.client.tags.includes("VIP");
      if (id === "nonmember") return !r.client.membership && r.visits >= 3;
      if (r.next) return false;
      if (id === "lapsed") return (ago(r.lastVisit) ?? 0) > 90;
      const d = ago("lastTox" in r ? r.lastTox : undefined);
      return d !== undefined && d >= 90 && d <= 150;
    })
    .sort((a, b) => b.spend - a.spend);
}
