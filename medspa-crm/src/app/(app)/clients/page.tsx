import Link from "next/link";
import { requireArea, visibleClients, visibleLocations } from "@/lib/auth";
import { addClient } from "@/lib/actions";
import { fmtDay } from "@/lib/time";
import { money } from "@/lib/format";
import { Avatar, Flash, Header, LocationFilter, locName, type Search } from "@/components/ui";

export default async function Clients({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("clients");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const spend = new Map<string, number>(), last = new Map<string, string>(), next = new Set<string>();
  for (const a of db.appointments) {
    if (a.status === "completed") {
      spend.set(a.clientId, (spend.get(a.clientId) ?? 0) + a.price);
      if (a.start > (last.get(a.clientId) ?? "")) last.set(a.clientId, a.start);
    }
    if ((a.status === "booked" || a.status === "confirmed") && Date.parse(a.start) > Date.now()) next.add(a.clientId);
  }
  const cutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const q = (sp.q ?? "").toLowerCase();
  const rows = visibleClients(db, user)
    .filter((c) => (!sp.loc || c.locationId === sp.loc) && (!q || `${c.name} ${c.phone} ${c.email} ${c.tags.join(" ")}`.toLowerCase().includes(q)))
    .filter((c) => sp.filter !== "lapsed" || (c.tags.includes("VIP") && !next.has(c.id) && last.has(c.id) && last.get(c.id)! < cutoff))
    .filter((c) => sp.filter !== "unsigned" || (next.has(c.id) && !c.consents.includes("Treatment consent")))
    .filter((c) => sp.filter !== "members" || c.membership)
    .filter((c) => sp.filter !== "vip" || c.tags.includes("VIP"))
    .sort((a, b) => (spend.get(b.id) ?? 0) - (spend.get(a.id) ?? 0));

  return (
    <>
      <Header title="Clients" sub={`${rows.length} clients · highest spend first`}>
        <LocationFilter locations={locations} value={sp.loc} extra={<input name="q" placeholder="Name, phone, tag" defaultValue={sp.q} aria-label="Search" />} />
      </Header>
      <Flash sp={sp} />
      <div className="tabs">
        {[["", "Everyone"], ["vip", "VIP"], ["members", "Members"], ["lapsed", "Lapsed VIPs"], ["unsigned", "Missing consent"]].map(([k, v]) => (
          <Link key={v} href={k ? `/clients?filter=${k}` : "/clients"} aria-current={(sp.filter ?? "") === k}>{v}</Link>
        ))}
      </div>
      {user.role !== "provider" && (
        <details className="card"><summary>Add a client</summary>
          <form action={addClient} className="row" style={{ marginTop: 10 }}>
            <input type="hidden" name="back" value="/clients" />
            <input name="name" placeholder="Full name" required /><input name="phone" placeholder="Phone" required /><input name="email" type="email" placeholder="Email" />
            <input name="source" placeholder="How they found us" />
            <select name="locationId" aria-label="Location">{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
            <label><input type="checkbox" name="smsConsent" /> Consented to texts</label>
            <button>Add</button>
          </form>
        </details>
      )}
      <section className="card scroll">
        <table>
          <thead><tr><th>Client</th><th>Location</th><th>Tags</th><th>Last visit</th><th>Next booked</th><th className="n">Spend (150 days)</th></tr></thead>
          <tbody>{rows.slice(0, 100).map((c) => (
            <tr key={c.id}>
              <td><div className="who"><Avatar name={c.name} /><div><Link href={`/clients/${c.id}`}>{c.name}</Link><div className="small muted">{c.phone}</div></div></div></td>
              <td>{locName(db, c.locationId)}</td>
              <td>{[...c.tags, ...(c.membership ? [c.membership.plan] : [])].map((t) => <span className="tag watch" key={t}>{t}</span>)}</td>
              <td>{last.has(c.id) ? fmtDay(last.get(c.id)!) : "None"}</td><td>{next.has(c.id) ? "Yes" : "No"}</td>
              <td className="n">{money(spend.get(c.id) ?? 0)}</td>
            </tr>
          ))}</tbody>
        </table>
        {rows.length > 100 && <p className="muted">Showing 100 of {rows.length}. Search to narrow.</p>}
      </section>
    </>
  );
}
