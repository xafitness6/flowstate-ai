import Link from "next/link";
import { requireArea, visibleClients, visibleLocations } from "@/lib/auth";
import { addPackage, recallTask, redeemPackage } from "@/lib/clinic-actions";
import { money } from "@/lib/format";
import { recall } from "@/lib/recall";
import { addDays, fmtDay } from "@/lib/time";
import { Flash, Header, Kpi, LocationFilter, locName, names, type Search } from "@/components/ui";

export default async function Recall({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("recall");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const ids = new Set(locations.filter((l) => !sp.loc || l.id === sp.loc).map((l) => l.id));
  const clients = new Map(visibleClients(db, user).map((c) => [c.id, c])), service = names(db.services);
  const due = recall(db, ids).filter((d) => clients.has(d.clientId));
  const today = new Date().toISOString().slice(0, 10);
  const open = db.packages.filter((p) => ids.has(p.locationId) && p.used < p.sessions && p.expires >= today).sort((a, b) => a.expires.localeCompare(b.expires));
  const owed = open.reduce((a, p) => a + (p.paid / p.sessions) * (p.sessions - p.used), 0);
  const deposits = db.appointments.filter((a) => ids.has(a.locationId) && a.deposit?.status === "paid" && (a.status === "booked" || a.status === "confirmed"));
  const back = <input type="hidden" name="back" value={sp.loc ? `/recall?loc=${sp.loc}` : "/recall"} />;
  return (
    <>
      <Header title="Rebooking and packages" sub="Who is due to come back, and what clients have already paid for">
        <LocationFilter locations={locations} value={sp.loc} />
      </Header>
      <Flash sp={sp} />
      <div className="grid">
        <Kpi k="Due to rebook" v={due.length} sub={`${money(due.reduce((a, d) => a + d.price, 0))} if each comes back once`} />
        <Kpi k="Prepaid, not yet used" v={money(owed)} sub={`${open.length} open packages`} />
        <Kpi k="Expiring in 60 days" v={open.filter((p) => p.expires <= addDays(today, 60)).length} sub="packages to book in now" />
        <Kpi k="Deposits held" v={money(deposits.reduce((a, x) => a + x.deposit!.amount, 0))} sub={`${deposits.length} upcoming visits`} />
      </div>
      <section className="card scroll">
        <h2>Due to rebook</h2>
        <table><thead><tr><th>Client</th><th>Treatment</th><th>Due</th><th className="n">Last paid</th><th></th></tr></thead>
          <tbody>{due.slice(0, 40).map((d) => (
            <tr key={d.clientId + d.serviceId}><td><Link href={`/clients/${d.clientId}`}>{clients.get(d.clientId)!.name}</Link><div className="small muted">{locName(db, d.locationId)}</div></td><td>{d.service}</td>
              <td>{d.overdue > 0 ? <span className="tag warning">{d.overdue} days over</span> : <span className="tag watch">{fmtDay(new Date(d.due).toISOString())}</span>}</td><td className="n">{money(d.price)}</td>
              <td><form action={recallTask}>{back}<input type="hidden" name="clientId" value={d.clientId} /><input type="hidden" name="service" value={d.service} /><button className="ghost">Add call task</button></form></td></tr>
          ))}</tbody></table>
        {!due.length && <p className="muted">Nobody is due.</p>}
      </section>
      <section className="card scroll">
        <h2>Packages, soonest to expire first</h2>
        <table><thead><tr><th>Client</th><th>Package</th><th>Where</th><th className="n">Left</th><th>Expires</th><th></th></tr></thead>
          <tbody>{open.slice(0, 40).map((p) => (
            <tr key={p.id}><td><Link href={`/clients/${p.clientId}`}>{clients.get(p.clientId)?.name ?? "Client"}</Link></td><td>{p.sessions} × {service.get(p.serviceId)}<div className="small muted">paid {money(p.paid)}</div></td><td>{locName(db, p.locationId)} only</td><td className="n">{p.sessions - p.used}</td><td>{p.expires}</td>
              <td><form action={redeemPackage}>{back}<input type="hidden" name="id" value={p.id} /><input type="hidden" name="locationId" value={p.locationId} /><button className="ghost">Use 1 session</button></form></td></tr>
          ))}</tbody></table>
      </section>
      <section className="card">
        <h2>Sell a package</h2>
        <form action={addPackage} className="row">{back}
          <select name="clientId" aria-label="Client">{[...clients.values()].filter((c) => ids.has(c.locationId)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone.slice(-4)}</option>)}</select>
          <select name="serviceId" aria-label="Service">{db.services.filter((s) => s.price > 0).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <input name="sessions" type="number" min="2" max="24" defaultValue={3} aria-label="Sessions" />
          <input name="paid" type="number" min="0" placeholder="Amount paid" aria-label="Amount paid" required />
          <button>Sell</button>
        </form>
      </section>
    </>
  );
}
