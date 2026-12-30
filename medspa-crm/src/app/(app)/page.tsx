import Link from "next/link";
import { requireArea, visibleLocations } from "@/lib/auth";
import { breakdown, decisions, locationStats, weeklyRevenue } from "@/lib/metrics";
import { compact, label, money, pct } from "@/lib/format";
import { RevenueChart } from "@/components/RevenueChart";
import { Bars, Flash, Header, type Search } from "@/components/ui";

const ICON = { critical: "▲", warning: "!", watch: "○" };

export default async function Dashboard({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("dashboard");
  const sp = await searchParams;
  const stats = visibleLocations(db, user).map((l) => locationStats(db, l)).sort((a, b) => a.attainment - b.attainment);
  const ids = new Set(stats.map((s) => s.loc.id));
  const todo = decisions(db, stats);
  const total = (k: "mtd" | "forecast" | "goal" | "booked14" | "mrr" | "newClients30" | "members") => stats.reduce((a, s) => a + s[k], 0);
  const avg = (k: "utilization" | "noShowRate" | "rebookRate") => stats.reduce((a, s) => a + s[k], 0) / (stats.length || 1);
  const { services, providers } = breakdown(db, ids);

  const since = Date.now() - 14 * 86_400_000;
  const calls = db.calls.filter((c) => Date.parse(c.startedAt) > since && (user.role === "owner" || (c.locationId && ids.has(c.locationId))));
  const count = (o: string) => calls.filter((c) => c.outcome === o).length;
  const leads = db.leads.filter((l) => ids.has(l.locationId));

  return (
    <>
      <Header title="Command center" sub={`${stats.length} location${stats.length === 1 ? "" : "s"} · ordered by what needs you first`} />
      <Flash sp={sp} />

      <section className="card">
        <h2>1. Decide today</h2>
        {!todo.length && <p className="good">✓ Nothing needs a decision right now.</p>}
        {todo.slice(0, sp.all ? todo.length : 6).map((d, i) => (
          <div className="decision" key={d.title}>
            <div className="rank">{i + 1}</div>
            <div>
              <span className={`tag ${d.severity}`}>{ICON[d.severity]} {label(d.severity)}</span> <strong>{d.title}</strong>
              <div className="muted">{d.why}</div>
              <div>→ <Link href={d.href}>{d.action}</Link></div>
            </div>
            <div className="right"><strong>{money(d.dollars)}</strong><div className="small muted">{d.basis}</div></div>
          </div>
        ))}
        {todo.length > 6 && <p><Link href={sp.all ? "/" : "/?all=1"}>{sp.all ? "Show top 6" : `Show all ${todo.length}`}</Link></p>}
      </section>

      <h2>2. Money this month</h2>
      <div className="grid">
        {[
          ["Collected month to date", compact(total("mtd")), "completed visits"],
          ["Month forecast", compact(total("forecast")), `${pct(total("forecast") / (total("goal") || 1))} of ${compact(total("goal"))} goal`],
          ["Booked, next 14 days", compact(total("booked14")), "on the books"],
          ["Membership revenue", compact(total("mrr")), `per month · ${total("members")} members`],
        ].map(([k, v, s]) => <div className="card kpi" key={k}><div className="k">{k}</div><div className="v">{v}</div><div className="small muted">{s}</div></div>)}
      </div>

      <section className="card">
        <h2>3. Location scorecard <span className="small muted">weakest first</span></h2>
        <div className="scroll"><table>
          <thead><tr><th>Location</th><th>Status</th><th className="n">Forecast / goal</th><th>Pace</th><th className="n">Next 7 days full</th><th className="n">No-show</th><th className="n">Rebooked</th><th className="n">Avg ticket</th><th className="n">New clients 30d</th></tr></thead>
          <tbody>{stats.map((s) => {
            const state = s.attainment < 0.85 || s.noShowRate > 0.09 ? "critical" : s.attainment < 0.95 ? "warning" : "good";
            return (
              <tr key={s.loc.id}>
                <td><Link href={`/locations/${s.loc.id}`}><strong>{s.loc.name}</strong></Link><div className="small muted">{s.loc.city}</div></td>
                <td><span className={`tag ${state}`}>{state === "good" ? "✓ On track" : state === "warning" ? "! Watch" : "▲ Act now"}</span></td>
                <td className="n">{compact(s.forecast)} / {compact(s.goal)}<div className="small muted">{pct(s.attainment)}</div></td>
                <td><div className="meter"><i style={{ width: pct(Math.min(1, s.attainment)) }} /></div></td>
                <td className="n">{pct(s.utilization)}</td><td className="n">{pct(s.noShowRate)}</td><td className="n">{pct(s.rebookRate)}</td>
                <td className="n">{money(s.avgTicket)}</td><td className="n">{s.newClients30}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <p className="small muted">Across locations: {pct(avg("utilization"))} of next week booked · {pct(avg("noShowRate"))} no-show · {pct(avg("rebookRate"))} of clients rebooked · {total("newClients30")} new clients in 30 days.</p>
      </section>

      <section className="card">
        <h2>4. Revenue trend <span className="small muted">last 16 weeks, completed visits</span></h2>
        <RevenueChart data={weeklyRevenue(db, ids)} />
      </section>

      <div className="two">
        <section className="card">
          <h2>5. Phones and pipeline</h2>
          <table><tbody>
            <tr><td>Calls handled, 14 days</td><td className="n">{calls.length}</td></tr>
            <tr><td>Booked on the call</td><td className="n">{count("booked")} ({pct(count("booked") / (calls.length || 1))})</td></tr>
            <tr><td>Missed</td><td className="n">{count("missed")}</td></tr>
            <tr><td>Open leads</td><td className="n">{leads.filter((l) => l.stage !== "won" && l.stage !== "lost").length}</td></tr>
            <tr><td>Open lead value (estimate)</td><td className="n">{money(leads.filter((l) => l.stage !== "won" && l.stage !== "lost").reduce((a, l) => a + l.value, 0))}</td></tr>
          </tbody></table>
          <p><Link href="/calls">Review calls →</Link></p>
        </section>
        <section className="card"><h2>6. Top services <span className="small muted">30 days</span></h2><Bars rows={services} /></section>
        <section className="card"><h2>7. Top providers <span className="small muted">30 days</span></h2><Bars rows={providers} /></section>
      </div>
    </>
  );
}
