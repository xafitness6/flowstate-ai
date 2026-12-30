import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { DB, Role, Staff } from "./types";
import { readDB } from "./store";
import { sessionSecret } from "./env";

const COOKIE = "medspa_session";
const sign = (v: string) => createHmac("sha256", sessionSecret()).update(v).digest("base64url");

export async function startSession(staff: Staff) {
  const body = `${staff.id}~${staff.sessionVersion ?? 0}.${Date.now() + 12 * 3600_000}`;
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 12 * 3600,
  });
}
export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(db: DB): Promise<Staff | null> {
  const [who, exp, mac] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!mac) return null;
  const good = sign(`${who}.${exp}`);
  if (mac.length !== good.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  if (Number(exp) < Date.now()) return null;
  const [id, version] = who.split("~");
  return db.staff.find((s) => s.id === id && s.active && String(s.sessionVersion ?? 0) === version) ?? null;
}

export type Area = "dashboard" | "schedule" | "clients" | "leads" | "calls" | "tasks" | "team" | "inventory" | "voice" | "marketing" | "reports" | "inbox" | "reviews" | "automations" | "clinic" | "products" | "recall" | "desk" | "setup" | "import" | "pay";
export const ACCESS: Record<Role, Area[]> = {
  owner: ["dashboard", "schedule", "clients", "leads", "calls", "tasks", "team", "inventory", "voice", "marketing", "reports", "inbox", "reviews", "automations", "clinic", "products", "recall", "desk", "setup", "import", "pay"],
  manager: ["dashboard", "schedule", "clients", "leads", "calls", "tasks", "team", "inventory", "marketing", "reports", "inbox", "reviews", "clinic", "products", "recall", "desk", "setup", "pay"],
  front_desk: ["schedule", "clients", "leads", "calls", "tasks", "inbox", "clinic", "recall", "desk"],
  provider: ["schedule", "clients", "tasks", "clinic", "pay"],
};
export const home = (role: Role) => (ACCESS[role].includes("dashboard") ? "/" : "/schedule");

export const canSeeLocation = (user: Staff, locationId?: string) =>
  user.role === "owner" || (!!locationId && user.locationIds.includes(locationId));

export const visibleLocations = (db: DB, user: Staff) => db.locations.filter((l) => canSeeLocation(user, l.id));

/** Providers only see clients they have an appointment with. */
export function visibleClients(db: DB, user: Staff) {
  if (user.role === "provider") {
    const ids = new Set(db.appointments.filter((a) => a.providerId === user.id).map((a) => a.clientId));
    return db.clients.filter((c) => ids.has(c.id));
  }
  return db.clients.filter((c) => canSeeLocation(user, c.locationId));
}

/** Page and action guard. */
export async function requireArea(area: Area) {
  const db = await readDB();
  const user = await currentUser(db);
  if (!user) redirect("/login");
  if (!ACCESS[user.role].includes(area)) redirect(home(user.role));
  return { db, user };
}
