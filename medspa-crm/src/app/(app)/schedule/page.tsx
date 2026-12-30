import Link from "next/link";
import { requireArea, visibleClients, visibleLocations } from "@/lib/auth";
import { availability } from "@/lib/booking";
import { createBooking, dragBooking, moveBooking, setStatus } from "@/lib/actions";
import { fmtDay, fmtTime, addDays, isDate, parts, zoned } from "@/lib/time";
import { label, money } from "@/lib/format";
import { CONSENTS, PAYMENTS } from "@/lib/types";
import { DragBoard } from "@/components/DragBoard";
import { Avatar, Flash, Header, LocationFilter, names, type Search } from "@/components/ui";

const HOUR = 84; // px, matches .cal in globals.css

export default async function Schedule({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("schedule");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const loc = locations.find((l) => l.id === sp.loc) ?? locations[0];
  const date = sp.date && isDate(sp.date) ? sp.date : parts(new Date(), loc.timezone).date;
  const service = db.services.find((s) => s.id === sp.service) ?? db.services[0];
  const base = `/schedule?loc=${loc.id}&date=${date}`;
  const clientName = names(db.clients), serviceName = names(db.services);
  const list = db.appointments
    .filter((a) => a.locationId === loc.id && a.status !== "cancelled" && parts(a.start, loc.timezone).date === date && (user.role !== "provider" || a.providerId === user.id))
    .sort((a, b) => a.start.localeCompare(b.start));
  const providers = db.staff.filter((s) => s.role === "provider" && s.locationIds.includes(loc.id) && (user.role === "provider" ? s.id === user.id : s.active || list.some((a) => a.providerId === s.id)));
  const picked = list.find((a) => a.id === sp.appt);
  const client = picked && db.clients.find((c) => c.id === picked.clientId);
  const missing = client ? CONSENTS.slice(0, 2).filter((c) => !client.consents.includes(c)) : [];
  const slots = user.role === "provider" ? [] : availability(db, loc, service, date);
  const clients = visibleClients(db, user).filter((c) => c.locationId === loc.id).sort((a, b) => a.name.localeCompare(b.name));
  const hours = Array.from({ length: loc.closeHour - loc.openHour }, (_, i) => loc.openHour + i);
  const open = picked && (picked.status === "booked" || picked.status === "confirmed");
  const past = picked && Date.parse(picked.start) <= Date.now();
  const hidden = picked && <><input type="hidden" name="id" value={picked.id} /><input type="hidden" name="back" value={base} /></>;
  const done = list.filter((a) => a.status === "completed");

  return (
    <>
      <Header title="Schedule" sub={`${loc.name} · ${fmtDay(zoned(date, 12, 0, loc.timezone).toISOString(), loc.timezone)} · ${list.length} visits · ${money(list.reduce((s, a) => s + a.price, 0))} on the day · ${money(done.reduce((s, a) => s + a.price, 0))} collected`}>
        <LocationFilter locations={locations} value={loc.id} all={false} extra={<input type="date" name="date" defaultValue={date} aria-label="Date" />} />
      </Header>
      <Flash sp={sp} />
      <div className="tabs">
        <Link href={`/schedule?loc=${loc.id}&date=${addDays(date, -1)}`}>← Previous</Link>
        <Link href={`/schedule?loc=${loc.id}`}>Today</Link>
        <Link href={`/schedule?loc=${loc.id}&date=${addDays(date, 1)}`}>Next →</Link>
      </div>

      {picked && client && (
        <section className="card panel">
          <div className="cardhead">
            <div className="who"><Avatar name={client.name} lg /><div>
              <h2><Link href={`/clients/${client.id}`}>{client.name}</Link></h2>
              <div className="muted">{serviceName.get(picked.serviceId)} · {fmtTime(picked.start, loc.timezone)} · {money(picked.price)} · {label(picked.status)}{picked.payment && ` · paid by ${picked.payment.toLowerCase()}`}{picked.deposit && ` · $${picked.deposit.amount} deposit ${picked.deposit.status}`}</div>
              {picked.used && <div className="small muted">Used {picked.used.qty} {picked.used.unit} of {picked.used.item}</div>}
            </div></div>
            <Link className="button ghost" href={base}>Close</Link>
          </div>
          {missing.length > 0 && <p className="tag critical">Missing: {missing.join(", ")}</p>}
          {open && past && (
            <form action={setStatus} className="row">
              {hidden}<input type="hidden" name="status" value="completed" />
              <b>Check out</b>
              <select name="payment" aria-label="Payment method">{PAYMENTS.map((p) => <option key={p}>{p}</option>)}</select>
              <select name="itemId" aria-label="Product used"><option value="">No product used</option>{db.inventory.filter((i) => i.locationId === loc.id).map((i) => <option key={i.id} value={i.id}>{i.name} ({i.onHand} {i.unit})</option>)}</select>
              <input name="qty" type="number" min="0" step="1" placeholder="Qty" style={{ width: 90 }} aria-label="Quantity used" />
              <button>Complete and record {money(picked.price)}</button>
            </form>
          )}
          {open && (
            <div className="row" style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              <form action={setStatus} className="inline">{hidden}
                {!past && picked.status === "booked" && <button name="status" value="confirmed">Confirm</button>}
                {past && <button className="ghost" name="status" value="no_show">No-show</button>}
                <button className="ghost" name="status" value="cancelled">Cancel visit</button>
              </form>
              {!past && user.role !== "provider" && <form action={moveBooking} className="inline">{hidden}<input type="datetime-local" name="when" step="900" required aria-label="New time" /><button className="ghost">Move</button></form>}
            </div>
          )}
        </section>
      )}

      <DragBoard action={dragBooking} fields={{ back: base }}>
      <section className="card cal" style={{ ["--cols" as string]: providers.length || 1 }}>
        <div className="ph" style={{ borderLeft: 0 }} />
        {providers.map((p) => <div className="ph" key={p.id}><Avatar name={p.name} /><div>{p.name}<div className="small muted">{p.title}</div></div></div>)}
        <div className="hours">{hours.map((h) => <div key={h}>{((h + 11) % 12) + 1} {h < 12 ? "am" : "pm"}</div>)}</div>
        {providers.map((p) => (
          <div className="col" key={p.id} style={{ height: hours.length * HOUR }} data-drop={user.role === "provider" ? undefined : p.id}>
            {list.filter((a) => a.providerId === p.id).map((a) => {
              const t = parts(a.start, loc.timezone);
              return (
                <Link key={a.id} data-drag={user.role !== "provider" && (a.status === "booked" || a.status === "confirmed") && Date.parse(a.start) > Date.now() ? a.id : undefined} href={`${base}&appt=${a.id}`} scroll className={`block ${a.status}${a.id === sp.appt ? " on" : ""}`}
                  title={`${fmtTime(a.start, loc.timezone)} ${clientName.get(a.clientId)} · ${serviceName.get(a.serviceId)} · ${label(a.status)}`}
                  style={{ top: ((t.hour - loc.openHour) * 60 + t.minute) * (HOUR / 60) + 1, height: Math.max(38, a.minutes * (HOUR / 60) - 3) }}>
                  <b>{clientName.get(a.clientId)}</b>{fmtTime(a.start, loc.timezone)} · {serviceName.get(a.serviceId)}
                </Link>
              );
            })}
          </div>
        ))}
      </section>
      </DragBoard>
      <p className="small muted">Drag an upcoming visit to move it. Solid green: checked out · dashed: not yet confirmed · red: no-show. Click any visit to check out, confirm or move it.</p>

      {user.role !== "provider" && (
        <section className="card">
          <div className="cardhead"><h2>New booking</h2></div>
          <form className="row">
            <input type="hidden" name="loc" value={loc.id} /><input type="hidden" name="date" value={date} />
            <select name="service" defaultValue={service.id} aria-label="Service">{db.services.filter((s) => !s.retired).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.minutes}m)</option>)}</select>
            <button className="ghost">Show open times</button>
          </form>
          {!slots.length ? <p className="muted">No open times for {service.name} on this day.</p> : (
            <form action={createBooking} className="row" style={{ marginTop: 10 }}>
              <input type="hidden" name="back" value={base} /><input type="hidden" name="locationId" value={loc.id} /><input type="hidden" name="serviceId" value={service.id} />
              <select name="start" aria-label="Time">{slots.map((s) => <option key={s.start} value={s.start}>{fmtTime(s.start, loc.timezone)}</option>)}</select>
              <select name="clientId" aria-label="Existing client"><option value="">New client →</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone.slice(-4)}</option>)}</select>
              <input name="name" placeholder="New client name" /><input name="phone" placeholder="Phone" />
              <button>Book</button>
            </form>
          )}
        </section>
      )}
    </>
  );
}
