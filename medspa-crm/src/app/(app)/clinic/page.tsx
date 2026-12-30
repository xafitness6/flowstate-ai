import Link from "next/link";
import { requireArea, visibleLocations } from "@/lib/auth";
import { needsOrder, readiness, today } from "@/lib/clinical";
import { fmtDay, fmtTime, DAY } from "@/lib/time";
import { Flash, Header, LocationFilter, names, type Search } from "@/components/ui";

export default async function Clinic({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("clinic");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const ids = new Set(locations.filter((l) => !sp.loc || l.id === sp.loc).map((l) => l.id));
  const now = Date.now();
  const clients = names(db.clients), service = new Map(db.services.map((s) => [s.id, s]));
  const charted = new Set(db.charts.map((c) => c.appointmentId));
  const visits = db.appointments
    .filter((a) => ids.has(a.locationId) && a.status !== "cancelled" && a.status !== "no_show" && needsOrder(service.get(a.serviceId)) &&
      today(db, a.locationId, new Date(a.start)) >= today(db, a.locationId) && Date.parse(a.start) < now + 7 * DAY && !charted.has(a.id) && (user.role !== "provider" || a.providerId === user.id || /NP|MD/.test(user.title)))
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((a) => ({ a, ...readiness(db, a) }));
  const noOrder = visits.filter((v) => !v.order).length;
  return (
    <>
      <Header title="Clinic board" sub={`${visits.length} injectable and microneedling visits in the next 7 days · ${noOrder} without a current order`}>
        <LocationFilter locations={locations} value={sp.loc} />
      </Header>
      <Flash sp={sp} />
      <p className="note">Each client needs an assessment and an order before treatment, and a screening within 2 days of the visit. Ontario nurses need a client-specific order from March 1, 2027.</p>
      <section className="card scroll">
        <table>
          <thead><tr><th>When</th><th>Client</th><th>Treatment</th><th>Order</th><th>Screening</th><th></th></tr></thead>
          <tbody>{visits.slice(0, 60).map(({ a, order, screen, service: s }) => {
            const tz = db.locations.find((l) => l.id === a.locationId)!.timezone;
            return (
              <tr key={a.id}>
                <td>{fmtDay(a.start, tz)} {fmtTime(a.start, tz)}</td><td>{clients.get(a.clientId)}</td><td>{s?.name}</td>
                <td>{order ? <span className="tag good">✓ Until {order.validUntil}</span> : <span className="tag critical">! Missing</span>}</td>
                <td>{!screen ? <span className="tag watch">○ Needed</span> : screen.flags.length ? <span className="tag critical">! Flagged</span> : <span className="tag good">✓ Clear</span>}</td>
                <td><Link className="button ghost" href={`/chart/${a.id}`}>Open</Link></td>
              </tr>
            );
          })}</tbody>
        </table>
        {!visits.length && <p className="muted">Nothing needing an order in the next 7 days.</p>}
      </section>
    </>
  );
}
