import Link from "next/link";
import { canSeeLocation, requireArea, visibleClients, visibleLocations } from "@/lib/auth";
import { availability, conflicts } from "@/lib/booking";
import { feedProblems } from "@/lib/connector";
import { assignTask, closeWaiting, joinWaitlist } from "@/lib/ops-actions";
import { addDays, DAY, fmtDay, fmtTime, parts, zoned } from "@/lib/time";
import { Flash, Header, Kpi, LocationFilter, locName, names, type Search } from "@/components/ui";

const age = (iso: string, now: number) => {
  const h = Math.max(0, Math.floor((now - Date.parse(iso)) / 3600_000));
  return h < 1 ? "just now" : h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`;
};

export default async function Desk({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("desk");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const mine = locations.filter((l) => !sp.loc || l.id === sp.loc);
  const ids = new Set(mine.map((l) => l.id));
  const now = Date.now(), today = new Date().toISOString().slice(0, 10);
  const clients = new Map(visibleClients(db, user).map((c) => [c.id, c])), service = names(db.services), staff = names(db.staff);
  const tasks = db.tasks.filter((t) => !t.done && ids.has(t.locationId ?? "") && Date.parse(t.due) <= now + DAY).sort((a, b) => a.due.localeCompare(b.due));
  const leads = db.leads.filter((l) => ids.has(l.locationId) && l.stage === "new").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const unconfirmed = db.appointments.filter((a) => ids.has(a.locationId) && a.status === "booked" && Date.parse(a.start) > now && Date.parse(a.start) < now + 2 * DAY).sort((a, b) => a.start.localeCompare(b.start));
  const problems = mine.flatMap((l) => conflicts(db, l, today, addDays(today, 14)).map((p) => ({ ...p, loc: l })));
  const waiting = db.waitlist.filter((w) => !w.done && ids.has(w.locationId) && w.to >= today && canSeeLocation(user, w.locationId)).map((w) => {
    const loc = db.locations.find((l) => l.id === w.locationId)!, svc = db.services.find((s) => s.id === w.serviceId)!;
    let date = w.from < today ? today : w.from, slot;
    for (let i = 0; i < 60 && date <= w.to && !slot; i++, date = addDays(date, 1)) slot = availability(db, loc, svc, date)[0];
    return { w, loc, slot };
  });
  const back = <input type="hidden" name="back" value={sp.loc ? `/desk?loc=${sp.loc}` : "/desk"} />;
  const team = (locationId?: string) => db.staff.filter((s) => s.active && s.role !== "owner" && s.locationIds.includes(locationId ?? ""));
  return (
    <>
      <Header title="Front desk" sub="Everything waiting on a person, oldest first"><LocationFilter locations={locations} value={sp.loc} /></Header>
      <Flash sp={sp} />
      {feedProblems(db).map((p) => <p className="card" key={p}><span className="tag critical">! Connected system</span> {p}. <Link href="/connections">Details</Link></p>)}
      <div className="grid deskstats">
        <Kpi k="Callbacks and tasks" v={tasks.length} sub={tasks[0] ? `oldest ${age(tasks[0].due, now)}` : "all clear"} />
        <Kpi k="New leads not contacted" v={leads.length} sub={leads[0] ? `oldest ${age(leads[0].createdAt, now)}` : "all clear"} />
        <Kpi k="Unconfirmed, next 2 days" v={unconfirmed.length} />
        <Kpi k="Schedule problems" v={problems.length} sub="next 14 days" />
      </div>
      {!!problems.length && (
        <section className="card scroll"><h2>Schedule problems</h2>
          <table><tbody>{problems.slice(0, 20).map((p, i) => (
            <tr key={i}><td>{fmtDay(zoned(p.date, 12, 0, p.loc.timezone).toISOString(), p.loc.timezone)}</td><td>{p.loc.name}</td><td><span className="tag critical">! {p.problem}</span></td>
              <td><Link href={`/schedule?loc=${p.loc.id}&date=${p.date}&appt=${p.appointmentId}`}>Fix</Link></td></tr>
          ))}</tbody></table>
        </section>
      )}
      <section className="card scroll"><h2>Callbacks and tasks</h2>
        <table><thead><tr><th>What</th><th>Waiting</th><th>Owner</th><th></th></tr></thead><tbody>{tasks.slice(0, 30).map((t) => (
          <tr key={t.id}><td>{t.title}<div className="small muted">{locName(db, t.locationId)} {t.phone}</div></td><td>{age(t.due, now)}</td>
            <td><form action={assignTask} className="inline">{back}<input type="hidden" name="id" value={t.id} />
              <select name="assigneeId" defaultValue={t.assigneeId ?? ""} aria-label="Owner of this task"><option value="">Nobody yet</option>{team(t.locationId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <button className="ghost">Assign</button></form></td>
            <td><form action={assignTask}>{back}<input type="hidden" name="id" value={t.id} /><button className="ghost" name="done" value="1">Done</button></form></td></tr>
        ))}</tbody></table>
        {!tasks.length && <p className="muted">Nothing waiting.</p>}
      </section>
      <div className="two">
        <section className="card scroll"><h2>Confirm these</h2>
          <table><tbody>{unconfirmed.slice(0, 15).map((a) => {
            const tz = db.locations.find((l) => l.id === a.locationId)!.timezone;
            return <tr key={a.id}><td>{fmtDay(a.start, tz)} {fmtTime(a.start, tz)}</td><td>{clients.get(a.clientId)?.name}<div className="small muted">{clients.get(a.clientId)?.phone} · {service.get(a.serviceId)} · {staff.get(a.providerId)}</div></td>
              <td><Link href={`/schedule?loc=${a.locationId}&date=${parts(a.start, tz).date}&appt=${a.id}`}>Open</Link></td></tr>;
          })}</tbody></table>
          {!unconfirmed.length && <p className="muted">All confirmed.</p>}
        </section>
        <section className="card scroll"><h2>New leads</h2>
          <table><tbody>{leads.slice(0, 15).map((l) => <tr key={l.id}><td>{l.name}<div className="small muted">{l.phone} · {l.interest} · {l.source}</div></td><td>{age(l.createdAt, now)}</td></tr>)}</tbody></table>
          <Link href="/leads">Open the pipeline</Link>
        </section>
      </div>
      <section className="card scroll"><h2>Waitlist</h2>
        <table><tbody>{waiting.map(({ w, loc, slot }) => (
          <tr key={w.id}><td>{clients.get(w.clientId)?.name}<div className="small muted">{service.get(w.serviceId)} · {loc.name} · {w.from} to {w.to}</div></td>
            <td>{slot ? <span className="tag good">✓ Open {fmtDay(slot.start, loc.timezone)} {fmtTime(slot.start, loc.timezone)}</span> : <span className="tag watch">○ Full</span>}</td>
            <td><form action={closeWaiting} className="inline">{back}<input type="hidden" name="id" value={w.id} />{slot && <button name="start" value={slot.start}>Book it</button>}<button className="ghost">Remove</button></form></td></tr>
        ))}</tbody></table>
        {!waiting.length && <p className="muted">Nobody is waiting.</p>}
        <form action={joinWaitlist} className="row" style={{ marginTop: 12 }}>{back}
          <select name="clientId" aria-label="Client">{[...clients.values()].filter((c) => ids.has(c.locationId)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 400).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone.slice(-4)}</option>)}</select>
          <select name="serviceId" aria-label="Service">{db.services.filter((s) => !s.retired).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <input type="date" name="from" defaultValue={today} aria-label="From" required /><input type="date" name="to" defaultValue={addDays(today, 14)} aria-label="To" />
          <button>Add to waitlist</button>
        </form>
      </section>
    </>
  );
}
