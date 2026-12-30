import { currentUser } from "@/lib/auth";
import { toCSV } from "@/lib/csv";
import { readDB } from "@/lib/store";
import { parts } from "@/lib/time";

export async function GET(_: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const db = await readDB();
  if ((await currentUser(db))?.role !== "owner") return new Response("not found", { status: 404 });
  const loc = new Map(db.locations.map((l) => [l.id, l])), client = new Map(db.clients.map((c) => [c.id, c]));
  const service = new Map(db.services.map((s) => [s.id, s.name])), staff = new Map(db.staff.map((s) => [s.id, s.name]));
  // Headers match what Import reads, so an export can be loaded back.
  const rows: unknown[][] | null =
    kind === "clients" ? [["Name", "Phone", "Email", "Location", "SMS consent"], ...db.clients.map((c) => [c.name, c.phone, c.email, loc.get(c.locationId)?.name, c.smsConsent ? "yes" : "no"])]
    : kind === "appointments" ? [["Client", "Phone", "Location", "Service", "Provider", "Date", "Time", "Duration", "Price", "Status"], ...db.appointments.map((a) => {
        const at = parts(a.start, loc.get(a.locationId)!.timezone), c = client.get(a.clientId);
        return [c?.name, c?.phone, loc.get(a.locationId)?.name, service.get(a.serviceId), staff.get(a.providerId), at.date, `${at.hour}:${String(at.minute).padStart(2, "0")}`, a.minutes, a.price, a.status];
      })]
    : kind === "packages" ? [["Client", "Phone", "Location", "Service", "Sessions", "Used", "Paid", "Expires"], ...db.packages.map((p) => [client.get(p.clientId)?.name, client.get(p.clientId)?.phone, loc.get(p.locationId)?.name, service.get(p.serviceId), p.sessions, p.used, p.paid, p.expires])]
    : null;
  if (!rows) return new Response("not found", { status: 404 });
  return new Response(toCSV(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${kind}.csv"`, "cache-control": "no-store" } });
}
