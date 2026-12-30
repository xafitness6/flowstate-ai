import Link from "next/link";
import { requireArea, visibleLocations } from "@/lib/auth";
import { breakdown, decisions, locationStats, trend, weeklyRevenue } from "@/lib/metrics";
import { compact, money, pct } from "@/lib/format";
import { parts } from "@/lib/time";
import { Briefing, Board, Cockpit, Priority, VIEWS } from "@/components/DashViews";
import { RevenueChart } from "@/components/RevenueChart";
import { Bars, Flash, Header, Kpi, Spark, type Search } from "@/components/ui";

export default async function Dashboard({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("dashboard");
  const sp = await searchParams;
  const stats = visibleLocations(db, user).map((l) => locationStats(db, l)).sort((a, b) => a.attainment - b.attainment);
  const ids = new Set(stats.map((s) => s.loc.id));
  const todo = decisions(db, stats);
  const total = (k: "mtd" | "forecast" | "goal" | "booked14" | "mrr" | "newClients30" | "members") => stats.reduce((a, s) => a + s[k], 0);
  const avg = (k: "utilization" | "rebookRate") => stats.reduce((a, s) => a + s[k], 0) / (stats.length || 1);
  const t = trend(db, ids);
  const weekly = weeklyRevenue(db, ids);
  const { services, providers } = breakdown(db, ids);
  const today = stats.flatMap((s) => {
    const d = parts(new Date(), s.loc.timezone).date;
    return db.appointments.filter((a) => a.locationId === s.loc.id && a.status !== "cancelled" && parts(a.start, s.loc.timezone).date === d);
  });
  const calls = db.calls.filter((c) => Date.parse(c.startedAt) > Date.now() - 14 * 86_400_000 && (user.role === "owner" || (c.locationId && ids.has(c.locationId))));
  const unread = db.messages.filter((m) => m.unread && m.locationId && ids.has(m.locationId)).length;
  const reviews = db.reviews.filter((r) => ids.has(r.locationId));
  const rating = reviews.reduce((a, r) => a + r.rating, 0) / (reviews.length || 1);
  const atStake = todo.reduce((a, d) => a + d.dollars, 0);
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/New_York" }).format(new Date()));

  const attainment = total("forecast") / (total("goal") || 1);
  const view = VIEWS.some(([v]) => v === sp.view) ? sp.view! : "priority";
  const facts = { forecast: total("forecast"), goal: total("goal"), mtd: total("mtd"), booked14: total("booked14"), mrr: total("mrr"), members: total("members") };

  return (
    <>
      <Header title={`Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, ${user.name.split(" ")[0]}`} sub={`${stats.length} location${stats.length === 1 ? "" : "s"} · ${today.length} visits today · ${today.filter((a) => a.status === "completed").length} checked out`}>
        <div className="tabs" role="group" aria-label="Dashboard layout">
          {VIEWS.map(([v, name]) => <Link key={v} href={v === "priority" ? "/" : `/?view=${v}`} aria-current={view === v}>{name}</Link>)}
        </div>
      </Header>
      <Flash sp={sp} />

      {view === "priority" && <Priority todo={todo} atStake={atStake} all={!!sp.all} facts={facts} />}
      {view === "briefing" && <Briefing todo={todo} atStake={atStake} all={!!sp.all} facts={facts} />}
      {view === "board" && <Board todo={todo} atStake={atStake} stats={stats} facts={facts} />}

      {view === "cockpit" && (
        <Cockpit todo={todo} atStake={atStake} all={!!sp.all} stats={stats} weekly={weekly} tiles={[
          { k: "Month forecast", v: compact(facts.forecast), sub: `${pct(facts.forecast / (facts.goal || 1))} of ${compact(facts.goal)}` },
          { k: "Revenue, 30 days", v: compact(t.cur.revenue), delta: t.revenue, sub: "vs prior 30", spark: weekly.slice(-8).map((w) => w.value) },
          { k: "Visits, 30 days", v: t.cur.visits.toLocaleString("en-US"), delta: t.visits, sub: "vs prior 30" },
          { k: "Average ticket", v: money(t.cur.ticket), delta: t.ticket, sub: "vs prior 30" },
        ]} />
      )}

      {view !== "board" && view !== "cockpit" && (
        <section className="card">
          <div className="cardhead"><h2>Locations</h2><span className="small muted">weakest first</span></div>
          <div className="scroll">
            <table>
              <thead><tr><th>Location</th><th>Month goal</th><th className="n">Forecast</th><th className="n">Next 7 days</th><th className="n">No-show</th><th className="n">Ticket</th><th className="trendcol">12 weeks</th></tr></thead>
              <tbody>
                {stats.map((s) => {
                  const tone = s.attainment >= 0.95 ? "good" : s.attainment >= 0.85 ? "warning" : "critical";
                  return (
                    <tr key={s.loc.id}>
                      <td><Link href={`/locations/${s.loc.id}`}><b>{s.loc.name}</b></Link></td>
                      <td><div className={`goal ${tone}`}><div className="meter"><i style={{ width: `${Math.min(100, s.attainment * 100)}%` }} /></div><b>{pct(s.attainment)}</b></div></td>
                      <td className="n">{compact(s.forecast)} <span className="muted">/ {compact(s.goal)}</span></td>
                      <td className="n">{pct(s.utilization)} full</td>
                      <td className={s.noShowRate > 0.09 ? "n critical" : "n"}>{pct(s.noShowRate)}</td>
                      <td className="n">{money(s.avgTicket)}</td>
                      <td className="trendcol"><Spark values={weeklyRevenue(db, new Set([s.loc.id]), 12).map((w) => w.value)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {view !== "cockpit" && (
      <div className="grid">
        <Kpi k="Revenue, 30 days" v={compact(t.cur.revenue)} delta={t.revenue} sub="vs prior 30" spark={weekly.map((w) => w.value)} />
        <Kpi k="Average ticket" v={money(t.cur.ticket)} delta={t.ticket} sub="vs prior 30" />
        <Kpi k="Visits, 30 days" v={t.cur.visits.toLocaleString("en-US")} delta={t.visits} sub="vs prior 30" />
        <Kpi k="Rebooking rate" v={pct(avg("rebookRate"))} sub={`${total("newClients30")} new clients in 30 days`} />
      </div>
      )}

      {view !== "cockpit" && (
      <div className="split">
        <section className="card"><div className="cardhead"><h2>Revenue trend</h2><span className="small muted">16 weeks</span></div><RevenueChart data={weekly} /></section>
        <section className="card">
          <div className="cardhead"><h2>Front desk pulse</h2></div>
          <table><tbody>
            <tr><td><Link href="/inbox">Unread messages</Link></td><td className="n"><b>{unread}</b></td></tr>
            <tr><td><Link href="/calls">Calls answered, 14 days</Link></td><td className="n"><b>{calls.length}</b></td></tr>
            <tr><td>Booked on the call</td><td className="n"><b>{pct(calls.filter((c) => c.outcome === "booked").length / (calls.length || 1))}</b></td></tr>
            <tr><td><Link href="/reviews">Average rating</Link></td><td className="n"><b>{rating.toFixed(1)} ★</b></td></tr>
            <tr><td><Link href="/leads">Open leads</Link></td><td className="n"><b>{db.leads.filter((l) => ids.has(l.locationId) && l.stage !== "won" && l.stage !== "lost").length}</b></td></tr>
          </tbody></table>
        </section>
      </div>
      )}

      <div className="two">
        <section className="card"><div className="cardhead"><h2>Top services</h2><span className="small muted">30 days</span></div><Bars rows={services.slice(0, 6)} /></section>
        <section className="card"><div className="cardhead"><h2>Top providers</h2><Link className="small accent" href="/reports">Full report →</Link></div><Bars rows={providers.slice(0, 6)} /></section>
      </div>
    </>
  );
}
