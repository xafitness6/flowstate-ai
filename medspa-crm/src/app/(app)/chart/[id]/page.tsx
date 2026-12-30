import { notFound } from "next/navigation";
import { canSeeLocation, requireArea } from "@/lib/auth";
import { saveChart, saveOrder, saveScreening } from "@/lib/clinic-actions";
import { canOrder, needsOrder, readiness, SCREEN_QUESTIONS, today } from "@/lib/clinical";
import { fmtDay, fmtTime, DAY } from "@/lib/time";
import { FaceMap, PhotoInput } from "@/components/ChartInputs";
import { Flash, Header, locName, names, type Search } from "@/components/ui";

export default async function ChartPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const { db, user } = await requireArea("clinic");
  const { id } = await params;
  const a = db.appointments.find((x) => x.id === id);
  if (!a || !canSeeLocation(user, a.locationId) || (user.role === "provider" && a.providerId !== user.id && !canOrder(user.title))) notFound();
  const c = db.clients.find((x) => x.id === a.clientId)!;
  const { service, order, screen, problems } = readiness(db, a);
  const chart = db.charts.find((x) => x.appointmentId === a.id);
  const history = db.charts.filter((x) => x.clientId === c.id && x.appointmentId !== a.id).sort((x, y) => y.at.localeCompare(x.at)).slice(0, 5);
  const injected = service!.category === "Injectables";
  const products = db.products.filter((p) => p.kind === "injectable" && db.inventory.some((i) => i.locationId === a.locationId && i.name === p.name && i.onHand > 0));
  const product = db.products.find((p) => p.name === (/filler/i.test(service!.name) ? "Hyaluronic filler" : "Botox"));
  const lots = [...new Set(db.purchases.filter((p) => p.locationId === a.locationId).map((p) => p.lot))];
  const tz = db.locations.find((l) => l.id === a.locationId)!.timezone;
  const clinical = user.role !== "front_desk";
  const canChart = (user.role === "provider" || user.role === "owner") && Date.parse(a.start) < Date.now() + DAY;
  const hidden = <><input type="hidden" name="appointmentId" value={a.id} /><input type="hidden" name="back" value={`/chart/${a.id}`} /></>;
  const productName = names(db.products);
  return (
    <>
      <Header title={c.name} sub={`${service!.name} · ${fmtDay(a.start, tz)} ${fmtTime(a.start, tz)} · ${locName(db, a.locationId)}`} />
      <Flash sp={await searchParams} />
      <div className="two">
        {needsOrder(service) && (
          <section className="card">
            <h2>1. Treatment order</h2>
            {order ? <p><span className="tag good">✓ Current until {order.validUntil}</span><br />{order.plan}<br /><span className="small muted">Assessed by {order.assessedBy} on {fmtDay(order.at, tz)}</span></p>
              : canOrder(user.title) && today(db, a.locationId, new Date(a.start)) >= today(db, a.locationId) ? (
                <form action={saveOrder} className="stack">{hidden}
                  <textarea name="plan" rows={3} required placeholder="Assessment and plan of care, including follow-up" aria-label="Plan of care" />
                  <label>Valid for <input name="months" type="number" min="1" max="12" defaultValue={6} style={{ width: 70 }} /> months</label>
                  <label><input type="checkbox" name="assessed" value="yes" required /> I assessed this client</label>
                  <button>Write order</button>
                </form>
              ) : <p><span className="tag critical">! No current order</span><br />{today(db, a.locationId, new Date(a.start)) < today(db, a.locationId) ? "The visit has passed; an order cannot be backdated." : "An NP or physician has to assess this client and write one."}</p>}
          </section>
        )}
        <section className="card">
          <h2>2. Screening</h2>
          {screen && <p>{screen.flags.length ? <span className="tag critical">! Flagged: {SCREEN_QUESTIONS.filter(([k]) => screen.flags.includes(k)).map(([, q]) => q).join("; ")}</span> : <span className="tag good">✓ Clear</span>}<br /><span className="small muted">{screen.by}, {fmtDay(screen.at, tz)}</span></p>}
          {!chart && (
            <form action={saveScreening} className="stack">{hidden}
              {SCREEN_QUESTIONS.map(([k, q]) => (
                <fieldset key={k}><legend>{q}</legend>
                  <label><input type="radio" name={k} value="no" required /> No</label> <label><input type="radio" name={k} value="yes" required /> Yes</label>
                </fieldset>
              ))}
              <button className={screen ? "ghost" : ""}>{screen ? "Screen again" : "Save screening"}</button>
            </form>
          )}
        </section>
      </div>
      {clinical && (
        <section className="card">
          <h2>3. {injected ? "Injection chart" : "Treatment record"}</h2>
          {chart ? (
            <>
              {chart.productId && <p><b>{chart.qty} {db.products.find((p) => p.id === chart.productId)?.unit} of {productName.get(chart.productId)}</b> · lot {chart.lot}</p>}
              <p>{chart.areas.map((x) => <span className="tag accent" key={x.area}>{x.area} {x.units}</span>)}</p>
              <p className="small muted">{chart.note}</p>
              <div className="row">{chart.photoIds.map((p) => <img key={p} src={`/photo/${p}`} alt="Treatment" className="shot" />)}</div>
            </>
          ) : !canChart ? <p className="muted">A provider charts this on the day of the visit.</p> : problems.length ? <p><span className="tag critical">! Locked: {problems.join(", ")}</span></p> : (
            <form action={saveChart} className="stack">{hidden}
              {injected && <>
              <div className="row">
                <select name="productId" defaultValue={product?.id} aria-label="Product" required>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}</select>
                <input name="lot" list="lots" placeholder="Lot number" aria-label="Lot number" required />
                <datalist id="lots">{lots.map((l) => <option key={l} value={l} />)}</datalist>
                <input name="qty" type="number" min="0" step="0.1" placeholder="Amount (if no face map)" aria-label="Amount" />
              </div>
              <FaceMap unit={product?.unit ?? "units"} />
              </>}
              {c.consents.includes("Photo release") ? <div className="row"><PhotoInput name="before" label="Before photo" /><PhotoInput name="after" label="After photo" /></div> : <p className="small muted">No photo release on file, so photos are off.</p>}
              <textarea name="note" rows={2} placeholder={injected ? "Notes" : "Settings and area treated"} aria-label="Notes" required={!injected} />
              <button>Save chart</button>
            </form>
          )}
          {!!history.length && <><h2 style={{ marginTop: 18 }}>Previous treatments</h2>
            <table><tbody>{history.map((h) => <tr key={h.id}><td>{fmtDay(h.at, tz)}</td><td>{productName.get(h.productId) ?? h.note}</td><td>{h.areas.map((x) => `${x.area} ${x.units}`).join(", ")}</td><td className="n">{h.qty || ""}</td></tr>)}</tbody></table></>}
        </section>
      )}
    </>
  );
}
