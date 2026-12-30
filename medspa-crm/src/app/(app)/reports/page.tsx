import { requireArea } from "@/lib/auth";
import { reports } from "@/lib/reports";
import { money, pct } from "@/lib/format";
import { Avatar, Bars, Header } from "@/components/ui";

const month = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });

export default async function Reports() {
  const { db, user } = await requireArea("reports");
  const r = reports(db, user);
  const Export = ({ id }: { id: string }) => <a className="button ghost" href={`/api/export/${id}`}>Export CSV</a>;
  return (
    <>
      <Header title="Reports" sub="Completed visits only" />
      <section className="card scroll">
        <div className="cardhead"><h2>Revenue by location</h2><Export id="revenue" /></div>
        <table><thead><tr><th>Location</th>{r.months.map((m) => <th className="n" key={m}>{month(m)}</th>)}</tr></thead>
          <tbody>
            {r.monthly.map((x) => <tr key={x.location}><td><b>{x.location}</b></td>{x.values.map((v, i) => <td className="n" key={i}>{money(v)}</td>)}</tr>)}
            <tr><td><b>Total</b></td>{r.months.map((m, i) => <td className="n" key={m}><b>{money(r.monthly.reduce((s, x) => s + x.values[i], 0))}</b></td>)}</tr>
          </tbody></table>
      </section>
      <div className="split">
        <section className="card scroll">
          <div className="cardhead"><h2>Provider performance and commission <span className="small muted">30 days</span></h2><Export id="commissions" /></div>
          <table><thead><tr><th>Provider</th><th className="n">Visits</th><th className="n">Revenue</th><th className="n">Rate</th><th className="n">Commission</th></tr></thead>
            <tbody>{r.providers.map((p) => (
              <tr key={p.name + p.location}><td><div className="who"><Avatar name={p.name} /><div><b>{p.name}</b><div className="small muted">{p.title} · {p.location}</div></div></div></td>
                <td className="n">{p.visits}</td><td className="n">{money(p.revenue)}</td><td className="n">{pct(p.rate)}</td><td className="n">{money(p.commission)}</td></tr>
            ))}</tbody></table>
        </section>
        <section className="card">
          <div className="cardhead"><h2>Where clients come from</h2><Export id="sources" /></div>
          <Bars rows={r.sources.map((s) => ({ name: `${s.source} (${s.clients})`, value: Math.round(s.spend) }))} />
          <p className="small muted">Bar: total spend by clients from each source. Best spend per client: {[...r.sources].sort((a, b) => b.per - a.per)[0]?.source}.</p>
        </section>
      </div>
    </>
  );
}
