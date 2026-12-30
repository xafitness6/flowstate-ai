import Link from "next/link";
import { notFound } from "next/navigation";
import { canSeeLocation, requireArea } from "@/lib/auth";
import { breakdown, decisions, locationStats, weeklyRevenue } from "@/lib/metrics";
import { setGoal } from "@/lib/actions";
import { label, money, pct } from "@/lib/format";
import { RevenueChart } from "@/components/RevenueChart";
import { Bars, Flash, Header, type Search } from "@/components/ui";

export default async function LocationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const { db, user } = await requireArea("dashboard");
  const { id } = await params;
  const loc = db.locations.find((l) => l.id === id);
  if (!loc || !canSeeLocation(user, loc.id)) notFound();
  const s = locationStats(db, loc);
  const ids = new Set([loc.id]);
  const { services, providers } = breakdown(db, ids);
  const todo = decisions(db, [s]);
  return (
    <>
      <Header title={loc.name} sub={`${loc.city} · ${loc.phone}`}><Link className="button" href={`/schedule?loc=${loc.id}`}>Open schedule</Link></Header>
      <Flash sp={await searchParams} />
      <div className="grid">
        {[["Forecast", money(s.forecast)], ["Goal", money(s.goal)], ["Collected MTD", money(s.mtd)], ["Next 7 days full", pct(s.utilization)], ["No-show rate", pct(s.noShowRate)], ["Membership / month", money(s.mrr)]].map(([k, v]) => (
          <div className="card kpi" key={k}><div className="k">{k}</div><div className="v">{v}</div></div>
        ))}
      </div>
      {user.role === "owner" && (
        <form action={setGoal} className="row card">
          <input type="hidden" name="id" value={loc.id} /><input type="hidden" name="back" value={`/locations/${loc.id}`} />
          <label>Monthly goal $ <input name="goal" type="number" min="1" step="1000" defaultValue={loc.monthlyGoal} /></label>
          <button>Update goal</button>
        </form>
      )}
      <section className="card"><h2>Decisions for this location</h2>
        {!todo.length && <p className="good">✓ Nothing flagged.</p>}
        {todo.map((d) => <p key={d.title}><span className={`tag ${d.severity}`}>{label(d.severity)}</span> <strong>{d.title}</strong> — {d.action}</p>)}
      </section>
      <section className="card"><h2>Weekly revenue</h2><RevenueChart data={weeklyRevenue(db, ids)} /></section>
      <div className="two">
        <section className="card"><h2>Services, 30 days</h2><Bars rows={services} /></section>
        <section className="card"><h2>Providers, 30 days</h2><Bars rows={providers} /></section>
      </div>
    </>
  );
}
