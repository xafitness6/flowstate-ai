import { requireArea } from "@/lib/auth";
import { saveAutomation } from "@/lib/actions";
import { Icon } from "@/components/icons";
import { Flash, Header, type Search } from "@/components/ui";

const WHEN = { booking_created: "An appointment is booked", visit_completed: "A visit is checked out", no_show: "A client no-shows", missed_call: "A call is missed", lead_created: "A new lead arrives", appointment_reminder: "A visit is within 24 hours" };

export default async function Automations({ searchParams }: { searchParams: Search }) {
  const { db } = await requireArea("automations");
  return (
    <>
      <Header title="Automations" sub="Follow-up that happens without anyone remembering to do it" />
      <Flash sp={await searchParams} />
      <div className="two">
        {db.automations.map((a) => (
          <section className="card" key={a.id} style={{ margin: 0 }}>
            <div className="cardhead">
              <div><div className="eyebrow">When: {WHEN[a.trigger]}</div><h2>{a.name}</h2></div>
              <form action={saveAutomation}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value="/automations" />
                <button name="toggle" value="1" className={a.enabled ? "" : "ghost"}>{a.enabled ? "On" : "Off"}</button></form>
            </div>
            <div className="who accent small"><Icon name="spark" /> Then: queue a text · {a.runs} runs</div>
            <form action={saveAutomation} style={{ marginTop: 10 }}>
              <input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value="/automations" />
              <textarea name="message" rows={3} defaultValue={a.message} style={{ width: "100%" }} aria-label={`${a.name} message`} />
              <button className="ghost">Save message</button>
            </form>
          </section>
        ))}
      </div>
      <p className="muted small">Placeholders: {"{first}"}, {"{location}"}, {"{time}"}. Texts queue in Conversations until a messaging provider is connected.</p>
    </>
  );
}
