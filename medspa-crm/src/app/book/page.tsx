import { readDB } from "@/lib/store";
import { availability } from "@/lib/booking";
import { addDays, fmtTime, isDate, parts } from "@/lib/time";
import { money } from "@/lib/format";
import { Flash, type Search } from "@/components/ui";
import { bookOnline } from "./actions";

export const dynamic = "force-dynamic";

export default async function Book({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const db = await readDB();
  const loc = db.locations.find((l) => l.id === sp.loc) ?? db.locations[0];
  const service = db.services.find((s) => s.id === sp.service && !s.retired) ?? db.services.find((s) => s.name === "Consultation" && !s.retired) ?? db.services.find((s) => !s.retired)!;
  const today = parts(new Date(), loc.timezone).date;
  const date = sp.date && isDate(sp.date) && sp.date >= today && sp.date <= addDays(today, 90) ? sp.date : addDays(today, 2);
  const slots = availability(db, loc, service, date);
  return (
    <div style={{ maxWidth: 640, margin: "0 auto", padding: "40px 16px" }}>
      <div className="eyebrow">Aurelia Medical Aesthetics</div>
      <h1>Book your visit</h1>
      {sp.done ? (
        <div className="card" style={{ marginTop: 20 }}><h2 className="good">✓ You're booked</h2><p>{sp.done}</p>{sp.manage && <p><a href={`/visit/${encodeURIComponent(sp.manage)}`}>Confirm, move or cancel this visit</a></p>}<a className="button ghost" href="/book">Book another</a></div>
      ) : (
        <>
          <p className="muted">Demo booking page. Please don't enter real personal information.</p>
          <Flash sp={sp} />
          <form className="card row">
            <select name="loc" defaultValue={loc.id} aria-label="Location">{db.locations.map((l) => <option key={l.id} value={l.id}>{l.name} · {l.city}</option>)}</select>
            <select name="service" defaultValue={service.id} aria-label="Service">{db.services.filter((s) => !s.retired).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.price ? `from ${money(s.price)}` : "complimentary"}</option>)}</select>
            <input type="date" name="date" defaultValue={date} min={today} aria-label="Date" />
            <button className="ghost">Show times</button>
          </form>
          {!slots.length ? <p className="card">No times left that day. Try another date.</p> : (
            <form action={bookOnline} className="card">
              <input type="hidden" name="locationId" value={loc.id} /><input type="hidden" name="serviceId" value={service.id} /><input type="hidden" name="date" value={date} />
              <h3>Choose a time</h3>
              <div className="row" style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "10px 0 16px" }}>
                {slots.map((s, i) => <label key={s.start} className="tag accent" style={{ fontSize: 13, padding: "6px 12px" }}><input type="radio" name="start" value={s.start} defaultChecked={i === 0} required /> {fmtTime(s.start, loc.timezone)}</label>)}
              </div>
              <div className="row" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <input name="name" placeholder="Full name" autoComplete="name" required /><input name="phone" type="tel" placeholder="Mobile phone" autoComplete="tel" required /><input name="email" type="email" placeholder="Email (optional)" autoComplete="email" />
              </div>
              <input name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999 }} />
              <p><label><input type="checkbox" name="policy" required /> I accept the cancellation policy: changes need {db.cancelHours ?? 48} hours notice or the deposit is kept.</label></p>
              <p><label><input type="checkbox" name="consent" /> Text me about this appointment. Message rates may apply; reply STOP to opt out.</label></p>
              <button>Confirm booking</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
