import { requireArea, visibleLocations } from "@/lib/auth";
import { setRate } from "@/lib/ops-actions";
import { money, pct } from "@/lib/format";
import { fmtDay, parts } from "@/lib/time";
import { Flash, Header, locName, names, type Search } from "@/components/ui";

export default async function Pay({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("pay");
  const sp = await searchParams;
  const ids = new Set(visibleLocations(db, user).map((l) => l.id));
  const thisMonth = new Date().toISOString().slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : thisMonth;
  const tz = new Map(db.locations.map((l) => [l.id, l.timezone]));
  const done = db.appointments.filter((a) => a.status === "completed" && ids.has(a.locationId) && parts(a.start, tz.get(a.locationId)!).date.startsWith(month));
  const people = db.staff.filter((s) => s.role === "provider" && (user.role === "provider" ? s.id === user.id : s.locationIds.some((l) => ids.has(l))));
  const rows = people.map((s) => {
    const mine = done.filter((a) => a.providerId === s.id);
    const revenue = mine.reduce((t, a) => t + a.price, 0);
    return { s, visits: mine, revenue, pay: revenue * (s.commission ?? 0) };
  }).sort((a, b) => b.revenue - a.revenue);
  const open = people.length === 1 ? rows[0] : rows.find((r) => r.s.id === sp.who);
  const service = names(db.services), client = names(db.clients);
  return (
    <>
      <Header title="Commission" sub="Completed visits times each person's rate. Every line can be checked.">
        <form className="row"><input type="month" name="month" defaultValue={month} max={thisMonth} aria-label="Month" /><button className="ghost">View</button></form>
      </Header>
      <Flash sp={sp} />
      <section className="card scroll">
        <table><thead><tr><th>Person</th><th>Location</th><th className="n">Visits</th><th className="n">Revenue</th><th className="n">Rate</th><th className="n">Commission</th><th></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.s.id}><td><b>{r.s.name}</b><div className="small muted">{r.s.title}</div></td><td>{locName(db, r.s.locationIds[0])}</td><td className="n">{r.visits.length}</td><td className="n">{money(r.revenue)}</td>
              <td className="n">{user.role === "owner" ? (
                <form action={setRate} className="inline"><input type="hidden" name="id" value={r.s.id} /><input type="hidden" name="back" value={`/pay?month=${month}`} />
                  <input name="rate" type="number" min="0" max="80" step="0.5" defaultValue={Math.round((r.s.commission ?? 0) * 1000) / 10} style={{ width: 75 }} aria-label={`${r.s.name} rate percent`} /> % <button className="ghost">Save</button></form>
              ) : pct(r.s.commission ?? 0)}</td>
              <td className="n"><b>{money(r.pay)}</b></td><td><a href={`/pay?month=${month}&who=${r.s.id}`}>Lines</a></td></tr>
          ))}</tbody></table>
      </section>
      {open && (
        <section className="card scroll"><h2>{open.s.name}, {month}</h2>
          <table><thead><tr><th>Date</th><th>Client</th><th>Service</th><th className="n">Price</th><th className="n">Commission</th></tr></thead>
            <tbody>{open.visits.sort((a, b) => a.start.localeCompare(b.start)).map((a) => <tr key={a.id}><td>{fmtDay(a.start, tz.get(a.locationId))}</td><td>{client.get(a.clientId)}</td><td>{service.get(a.serviceId)}</td><td className="n">{money(a.price)}</td><td className="n">{money(a.price * (open.s.commission ?? 0))}</td></tr>)}</tbody></table>
        </section>
      )}
      <p className="note">Uses the service price at booking. Tips, discounts, tax and product costs are not included.</p>
    </>
  );
}
