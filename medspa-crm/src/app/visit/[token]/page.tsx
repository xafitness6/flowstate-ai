import { availability } from "@/lib/booking";
import { manageVisit } from "@/lib/ops-actions";
import { readDB } from "@/lib/store";
import { addDays, fmtDay, fmtTime, isDate, parts } from "@/lib/time";
import { visitId } from "@/lib/visitlink";
import { Flash, type Search } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

export default async function Visit({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Search }) {
  const { token } = await params;
  const sp = await searchParams;
  const db = await readDB();
  const id = visitId(token);
  const a = id ? db.appointments.find((x) => x.id === id) : undefined;
  const wrap = (body: React.ReactNode) => <div style={{ maxWidth: 560, margin: "0 auto", padding: "40px 16px" }}><div className="eyebrow">Aurelia Medical Aesthetics</div><h1>Your visit</h1><Flash sp={sp} />{body}</div>;
  if (!a) return wrap(<p className="card">This link is not valid. Please call us.</p>);
  const loc = db.locations.find((l) => l.id === a.locationId)!, service = db.services.find((s) => s.id === a.serviceId)!;
  const open = (a.status === "booked" || a.status === "confirmed") && Date.parse(a.start) > Date.now();
  const hours = a.policy?.hours ?? db.cancelHours ?? 48;
  const late = Date.parse(a.start) - Date.now() < hours * 3600_000;
  const today = parts(new Date(), loc.timezone).date;
  const date = sp.date && isDate(sp.date) && sp.date >= today && sp.date <= addDays(today, 90) ? sp.date : parts(a.start, loc.timezone).date;
  const slots = open && !late ? availability(db, loc, service, date) : [];
  const hidden = <input type="hidden" name="token" value={token} />;
  return wrap(
    <>
      <section className="card"><h2>{service.name}</h2><p>{fmtDay(a.start, loc.timezone)} at {fmtTime(a.start, loc.timezone)}<br />{loc.name} · {loc.phone}</p>
        <p><span className="tag watch">{a.status === "no_show" ? "Missed" : a.status}</span></p></section>
      {open && (
        <>
          {a.status === "booked" && <form action={manageVisit} className="card">{hidden}<button name="action" value="confirm">Confirm I am coming</button></form>}
          {late ? <p className="card">Your visit is within {hours} hours. To move it, please call us.</p> : (
            <section className="card"><h2>Move it</h2>
              <form className="row"><input type="date" name="date" defaultValue={date} min={today} aria-label="New date" /><button className="ghost">Show times</button></form>
              {!slots.length ? <p className="muted">No times that day.</p> : (
                <form action={manageVisit} className="row" style={{ marginTop: 10 }}>{hidden}
                  <select name="start" aria-label="New time">{slots.map((s) => <option key={s.start} value={s.start}>{fmtTime(s.start, loc.timezone)}</option>)}</select>
                  <button name="action" value="move">Move my visit</button>
                </form>
              )}
            </section>
          )}
          <form action={manageVisit} className="card stack">{hidden}<h2>Cancel</h2>
            {late && <label><input type="checkbox" name="late" value="yes" required /> I understand that cancelling within {hours} hours means my deposit is kept.</label>}
            <button className="ghost" name="action" value="cancel">Cancel my visit</button>
          </form>
        </>
      )}
    </>,
  );
}
