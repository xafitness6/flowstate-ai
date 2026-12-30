import Link from "next/link";
import { requireArea, visibleLocations } from "@/lib/auth";
import { saveCampaign } from "@/lib/actions";
import { audience, AUDIENCES } from "@/lib/segments";
import { money } from "@/lib/format";
import { fmtDay } from "@/lib/time";
import { Avatar, Flash, Header, LocationFilter, locName, type Search } from "@/components/ui";

export default async function Marketing({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("marketing");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const loc = locations.find((l) => l.id === sp.loc)?.id;
  const segments = AUDIENCES.map((a) => ({ ...a, rows: audience(db, user, a.id, loc) }));
  const chosen = segments.find((s) => s.id === sp.a) ?? segments[0];
  const textable = chosen.rows.filter((r) => r.client.smsConsent);
  const link = (id: string) => `/marketing?a=${id}${loc ? `&loc=${loc}` : ""}`;
  const mine = db.campaigns.filter((c) => !c.locationId || locations.some((l) => l.id === c.locationId));
  return (
    <>
      <Header title="Marketing" sub="Audiences built from real visit history"><LocationFilter locations={locations} value={loc} extra={<input type="hidden" name="a" value={chosen.id} />} /></Header>
      <Flash sp={sp} />
      <div className="grid">
        {segments.map((s) => (
          <Link key={s.id} href={link(s.id)} className="card loc" style={s.id === chosen.id ? { borderColor: "var(--accent)" } : undefined}>
            <div className="eyebrow">{s.name}</div><div className="money" style={{ fontSize: 36 }}>{s.rows.length}</div><div className="small muted">{s.hint}</div>
          </Link>
        ))}
      </div>
      <div className="split">
        <section className="card scroll">
          <div className="cardhead"><h2>{chosen.name}</h2><a className="button ghost" href={`/api/export/audience?a=${chosen.id}${loc ? `&loc=${loc}` : ""}`}>Export CSV</a></div>
          <table><thead><tr><th>Client</th><th>Location</th><th>Texts</th><th className="n">Lifetime spend</th></tr></thead>
            <tbody>{chosen.rows.slice(0, 15).map((r) => (
              <tr key={r.client.id}><td><div className="who"><Avatar name={r.client.name} /><Link href={`/clients/${r.client.id}`}>{r.client.name}</Link></div></td>
                <td>{locName(db, r.client.locationId)}</td><td>{r.client.smsConsent ? <span className="tag good">Consented</span> : <span className="tag watch">No consent</span>}</td><td className="n">{money(r.spend)}</td></tr>
            ))}</tbody></table>
          {chosen.rows.length > 15 && <p className="small muted">Top 15 of {chosen.rows.length}. Export for the full list.</p>}
        </section>
        <section className="card">
          <h2>Compose</h2>
          <p className="small muted">{textable.length} of {chosen.rows.length} consented to texts. Only they are included.</p>
          <form action={saveCampaign}>
            <input type="hidden" name="audience" value={chosen.id} /><input type="hidden" name="locationId" value={loc ?? ""} /><input type="hidden" name="back" value={link(chosen.id)} />
            <p><input name="name" defaultValue={`${chosen.name} outreach`} style={{ width: "100%" }} aria-label="Campaign name" required /></p>
            <p><textarea key={chosen.id} name="message" rows={5} defaultValue={chosen.draft} style={{ width: "100%" }} aria-label="Message" required /></p>
            <button>Save campaign</button>
          </form>
          <h3 style={{ marginTop: 18 }}>Saved</h3>
          {!mine.length && <p className="muted small">No campaigns yet.</p>}
          {mine.slice(-6).reverse().map((c) => <p key={c.id}><b>{c.name}</b> <span className="tag good">Ready</span><br /><span className="small muted">{c.recipients} recipients · {c.createdBy} · {fmtDay(c.createdAt)}</span></p>)}
          <p className="small muted">Sending needs a messaging provider; nothing leaves this system yet.</p>
        </section>
      </div>
    </>
  );
}
