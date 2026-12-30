import { ACCESS, currentUser, visibleLocations } from "@/lib/auth";
import { readDB } from "@/lib/store";
import { reports } from "@/lib/reports";
import { audience, AUDIENCES, type AudienceId } from "@/lib/segments";

// Quote every cell, and defuse values a spreadsheet would run as a formula.
const cell = (v: unknown) => {
  const s = String(v ?? "");
  return `"${(typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export async function GET(req: Request, ctx: { params: Promise<{ report: string }> }) {
  const db = await readDB();
  const user = await currentUser(db);
  const { report } = await ctx.params;
  if (!user || !ACCESS[user.role].includes(report === "audience" ? "marketing" : "reports")) return new Response("Forbidden", { status: 403 });

  let rows: unknown[][];
  if (report === "audience") {
    const q = new URL(req.url).searchParams;
    const a = AUDIENCES.find((x) => x.id === q.get("a"));
    if (!a) return new Response("Unknown audience", { status: 404 });
    const loc = visibleLocations(db, user).find((l) => l.id === q.get("loc"))?.id;
    rows = [["name", "phone", "email", "texts_ok", "lifetime_spend"], ...audience(db, user, a.id as AudienceId, loc).map((r) => [r.client.name, r.client.phone.replace("+1", ""), r.client.email, r.client.smsConsent ? "yes" : "no", r.spend])];
  } else {
    const r = reports(db, user);
    if (report === "revenue") rows = [["location", ...r.months], ...r.monthly.map((x) => [x.location, ...x.values])];
    else if (report === "commissions") rows = [["provider", "location", "visits", "revenue", "rate", "commission"], ...r.providers.map((p) => [p.name, p.location, p.visits, p.revenue, p.rate, Math.round(p.commission * 100) / 100])];
    else if (report === "sources") rows = [["source", "clients", "total_spend"], ...r.sources.map((s) => [s.source, s.clients, s.spend])];
    else return new Response("Unknown report", { status: 404 });
  }
  return new Response(rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${report}.csv"` },
  });
}
