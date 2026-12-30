import { notFound } from "next/navigation";
import { requireArea, visibleClients } from "@/lib/auth";
import { updateClient } from "@/lib/actions";
import { fmtDay, fmtTime } from "@/lib/time";
import { label, money } from "@/lib/format";
import { CONSENTS } from "@/lib/types";
import { Avatar, Flash, Header, locName, names, type Search } from "@/components/ui";

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const { db, user } = await requireArea("clients");
  const { id } = await params;
  const c = visibleClients(db, user).find((x) => x.id === id);
  if (!c) notFound();
  const history = db.appointments.filter((a) => a.clientId === c.id).sort((a, b) => b.start.localeCompare(a.start));
  const service = names(db.services), staff = names(db.staff);
  const done = history.filter((a) => a.status === "completed");
  const hidden = <><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value={`/clients/${c.id}`} /></>;
  return (
    <>
      <Header title={c.name} sub={`${c.phone} · ${c.email || "no email"} · ${locName(db, c.locationId)} · found us via ${c.source}`} />
      <Flash sp={await searchParams} />
      <section className="card hero">
        <Avatar name={c.name} lg />
        <div>
          <div>{c.tags.map((t) => <span className="tag accent" key={t}>{t}</span>)}{c.membership && <span className="tag good">{c.membership.plan}</span>}</div>
          <div className="small muted">Client since {fmtDay(c.createdAt)}</div>
          <form action={updateClient} className="row" style={{ marginTop: 10 }}>{hidden}<input type="hidden" name="consentForm" value="1" />
            {CONSENTS.map((x) => <label key={x} className={`tag ${c.consents.includes(x) ? "good" : "warning"}`}><input type="checkbox" name="consents" value={x} defaultChecked={c.consents.includes(x)} /> {x}</label>)}
            <button className="ghost">Save consents</button>
          </form>
        </div>
      </section>
      <div className="grid">
        {[["Visits", done.length], ["Spend", money(done.reduce((a, x) => a + x.price, 0))], ["Membership", c.membership ? `${money(c.membership.monthly)}/mo` : "None"], ["Text consent", c.smsConsent ? "Yes" : "No"]].map(([k, v]) => (
          <div className="card kpi" key={k}><div className="k">{k}</div><div className="v">{v}</div></div>
        ))}
      </div>
      <div className="two">
        <section className="card">
          <h2>Notes</h2>
          {c.notes.map((n, i) => <p key={i}>{n.text}<br /><span className="small muted">{n.by} · {fmtDay(n.at)}</span></p>)}
          <form action={updateClient} className="row">{hidden}<textarea name="note" rows={3} style={{ width: "100%" }} placeholder="Add a note (demo data only, no real patient information)" required /><button>Add note</button></form>
          {user.role !== "provider" && (
            <form action={updateClient} className="row" style={{ marginTop: 14 }}>{hidden}<input name="tags" defaultValue={c.tags.join(", ")} aria-label="Tags" placeholder="Tags, comma separated" /><button className="ghost">Save tags</button></form>
          )}
        </section>
        <section className="card scroll">
          <h2>History</h2>
          <table><tbody>{history.slice(0, 40).map((a) => {
            const tz = db.locations.find((l) => l.id === a.locationId)!.timezone;
            return <tr key={a.id}><td>{fmtDay(a.start, tz)} {fmtTime(a.start, tz)}</td><td>{service.get(a.serviceId)}<div className="small muted">{staff.get(a.providerId)}</div></td><td>{label(a.status)}</td><td className="n">{money(a.price)}</td></tr>;
          })}</tbody></table>
          {!history.length && <p className="muted">No appointments yet.</p>}
        </section>
      </div>
    </>
  );
}
