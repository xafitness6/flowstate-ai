import { requireArea, visibleLocations } from "@/lib/auth";
import { addTimeOff, saveHours, saveService, saveShift } from "@/lib/ops-actions";
import { Flash, Header, names, type Search } from "@/components/ui";
import type { Service } from "@/lib/types";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const Days = ({ on }: { on: number[] }) => <span>{DAYS.map((d, i) => <label key={d} className="day"><input type="checkbox" name="days" value={i} defaultChecked={on.includes(i)} /> {d}</label>)}</span>;

export default async function Setup({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("setup");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const loc = locations.find((l) => l.id === sp.loc) ?? locations[0];
  const team = db.staff.filter((s) => s.active && s.role === "provider" && s.locationIds.includes(loc.id));
  const who = names(db.staff), today = new Date().toISOString().slice(0, 10);
  const back = <input type="hidden" name="back" value={`/setup?loc=${loc.id}`} />;
  const serviceForm = (s?: Service) => (
    <form action={saveService} className="row" key={s?.id ?? "new"}>{back}<input type="hidden" name="id" value={s?.id ?? ""} />
      <input name="name" defaultValue={s?.name} placeholder="New service name" aria-label="Name" required style={{ minWidth: 230 }} />
      <input name="category" defaultValue={s?.category} placeholder="Category" aria-label="Category" style={{ width: 130 }} />
      <label>Minutes <input name="minutes" type="number" min="5" step="5" defaultValue={s?.minutes ?? 30} style={{ width: 80 }} /></label>
      <label>Price <input name="price" type="number" min="0" step="0.01" defaultValue={s?.price ?? 0} style={{ width: 100 }} /></label>
      <label>Clean-up <input name="buffer" type="number" min="0" step="5" defaultValue={s?.buffer ?? 0} style={{ width: 70 }} /></label>
      {s && <label><input type="checkbox" name="retired" defaultChecked={s.retired} /> Hidden</label>}
      <button className={s ? "ghost" : ""}>{s ? "Save" : "Add service"}</button>
    </form>
  );
  return (
    <>
      <Header title="Booking setup" sub="What can be booked, when, and with whom">
        <form className="row"><select name="loc" defaultValue={loc.id} aria-label="Location">{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select><button className="ghost">View</button></form>
      </Header>
      <Flash sp={sp} />
      <section className="card"><h2>{loc.name} hours and rooms</h2>
        <form action={saveHours} className="row">{back}<input type="hidden" name="id" value={loc.id} /><Days on={loc.openDays} />
          <label>Opens at <input name="openHour" type="number" min="0" max="23" defaultValue={loc.openHour} style={{ width: 70 }} /></label>
          <label>Closes at <input name="closeHour" type="number" min="1" max="24" defaultValue={loc.closeHour} style={{ width: 70 }} /></label>
          <label>Rooms <input name="rooms" type="number" min="0" defaultValue={loc.rooms ?? ""} placeholder="No limit" style={{ width: 100 }} /></label>
          <button>Save</button>
        </form>
      </section>
      <section className="card"><h2>Weekly shifts</h2>
        <p className="note">No shift means the person can be booked whenever the clinic is open.</p>
        {team.map((s) => (
          <form action={saveShift} className="row line" key={s.id}>{back}<input type="hidden" name="id" value={s.id} />
            <b style={{ minWidth: 180 }}>{s.name}<div className="small muted">{s.shift ? "Own shift" : "Clinic hours"}</div></b>
            <Days on={s.shift?.days ?? loc.openDays} />
            <input type="time" name="start" defaultValue={clock(s.shift?.start ?? loc.openHour * 60)} aria-label={`${s.name} starts`} />
            <input type="time" name="end" defaultValue={clock(s.shift?.end ?? loc.closeHour * 60)} aria-label={`${s.name} ends`} />
            <button className="ghost">Save shift</button>{s.shift && <button className="ghost" name="clear" value="1">Use clinic hours</button>}
          </form>
        ))}
      </section>
      <section className="card"><h2>Time off</h2>
        {db.timeOff.filter((o) => o.to >= today && team.some((s) => s.id === o.staffId)).map((o) => (
          <form action={addTimeOff} className="row line" key={o.id}>{back}<span>{who.get(o.staffId)} · {o.from} to {o.to} · {o.reason}</span><button className="ghost" name="remove" value={o.id}>Remove</button></form>
        ))}
        <form action={addTimeOff} className="row">{back}
          <select name="staffId" aria-label="Who">{team.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <input type="date" name="from" min={today} required aria-label="First day" /><input type="date" name="to" min={today} aria-label="Last day" />
          <input name="reason" placeholder="Reason" aria-label="Reason" /><button>Block time</button>
        </form>
      </section>
      {user.role === "owner" && (
        <section className="card"><h2>Service menu</h2>
          <p className="note">Prices and lengths here are what online booking and the voice agent use.</p>
          <div className="stack">{db.services.map((s) => serviceForm(s))}{serviceForm()}</div>
        </section>
      )}
    </>
  );
}
