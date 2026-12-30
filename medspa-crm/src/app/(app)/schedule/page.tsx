import Link from "next/link";
import { requireArea, visibleClients, visibleLocations } from "@/lib/auth";
import { availability } from "@/lib/booking";
import { createBooking, moveBooking, setStatus } from "@/lib/actions";
import { fmtDay, fmtTime, addDays, isDate, parts, zoned } from "@/lib/time";
import { label, money } from "@/lib/format";
import { Flash, Header, LocationFilter, names, type Search } from "@/components/ui";

export default async function Schedule({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("schedule");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const loc = locations.find((l) => l.id === sp.loc) ?? locations[0];
  const date = sp.date && isDate(sp.date) ? sp.date : parts(new Date(), loc.timezone).date;
  const service = db.services.find((s) => s.id === sp.service) ?? db.services[0];
  const back = `/schedule?loc=${loc.id}&date=${date}&service=${service.id}`;
  const clientName = names(db.clients), staffName = names(db.staff), serviceName = names(db.services);
  const list = db.appointments
    .filter((a) => a.locationId === loc.id && parts(a.start, loc.timezone).date === date && (user.role !== "provider" || a.providerId === user.id))
    .sort((a, b) => a.start.localeCompare(b.start));
  const slots = user.role === "provider" ? [] : availability(db, loc, service, date);
  const clients = visibleClients(db, user).filter((c) => c.locationId === loc.id).sort((a, b) => a.name.localeCompare(b.name));
  const Hidden = ({ id }: { id: string }) => <><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /></>;
  const nav = (d: string) => `/schedule?loc=${loc.id}&date=${d}&service=${service.id}`;

  return (
    <>
      <Header title="Schedule" sub={`${loc.name} · ${fmtDay(zoned(date, 12, 0, loc.timezone).toISOString(), loc.timezone)}`}>
        <LocationFilter locations={locations} value={loc.id} all={false} extra={<input type="date" name="date" defaultValue={date} aria-label="Date" />} />
      </Header>
      <Flash sp={sp} />
      <p><Link href={nav(addDays(date, -1))}>← Previous day</Link> · <Link href={nav(addDays(date, 1))}>Next day →</Link></p>

      {user.role !== "provider" && (
        <section className="card">
          <h2>New booking</h2>
          <form className="row">
            <input type="hidden" name="loc" value={loc.id} /><input type="hidden" name="date" value={date} />
            <select name="service" defaultValue={service.id} aria-label="Service">{db.services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.minutes}m)</option>)}</select>
            <button className="ghost">Show open times</button>
          </form>
          {!slots.length ? <p className="muted">No open times for {service.name} on this day.</p> : (
            <form action={createBooking} className="row" style={{ marginTop: 10 }}>
              <input type="hidden" name="back" value={back} /><input type="hidden" name="locationId" value={loc.id} /><input type="hidden" name="serviceId" value={service.id} />
              <select name="start" aria-label="Time">{slots.map((s) => <option key={s.start} value={s.start}>{fmtTime(s.start, loc.timezone)}</option>)}</select>
              <select name="clientId" aria-label="Existing client"><option value="">New client →</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone.slice(-4)}</option>)}</select>
              <input name="name" placeholder="New client name" /><input name="phone" placeholder="Phone" />
              <button>Book</button>
            </form>
          )}
        </section>
      )}

      <section className="card scroll">
        <table>
          <thead><tr><th>Time</th><th>Client</th><th>Service</th><th>Provider</th><th className="n">Price</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{list.map((a) => {
            const open = a.status === "booked" || a.status === "confirmed";
            const past = Date.parse(a.start) <= Date.now();
            return (
              <tr key={a.id}>
                <td>{fmtTime(a.start, loc.timezone)}<div className="small muted">{a.minutes}m</div></td>
                <td><Link href={`/clients/${a.clientId}`}>{clientName.get(a.clientId)}</Link>{a.channel === "voice_agent" && <div className="small muted">booked by voice agent</div>}</td>
                <td>{serviceName.get(a.serviceId)}</td><td>{staffName.get(a.providerId)}</td><td className="n">{money(a.price)}</td>
                <td><span className={`tag ${a.status === "no_show" || a.status === "cancelled" ? "critical" : a.status === "booked" ? "warning" : "good"}`}>{label(a.status)}</span></td>
                <td>{open && (
                  <>
                    <form action={setStatus} className="inline"><Hidden id={a.id} />
                      {!past && a.status === "booked" && <button className="ghost" name="status" value="confirmed">Confirm</button>}
                      {past && <><button name="status" value="completed">Check out</button><button className="ghost" name="status" value="no_show">No-show</button></>}
                      <button className="ghost" name="status" value="cancelled">Cancel</button>
                    </form>
                    {!past && user.role !== "provider" && (
                      <details><summary className="small">Move</summary>
                        <form action={moveBooking} className="inline"><Hidden id={a.id} /><input type="datetime-local" name="when" step="900" required aria-label="New time" /><button>Move</button></form>
                      </details>
                    )}
                  </>
                )}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {!list.length && <p className="muted">No appointments this day.</p>}
      </section>
    </>
  );
}
