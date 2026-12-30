import { requireArea, visibleLocations } from "@/lib/auth";
import { updateInventory } from "@/lib/actions";
import { money } from "@/lib/format";
import { addDays } from "@/lib/time";
import { Flash, Header, LocationFilter, locName, type Search } from "@/components/ui";

export default async function Inventory({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("inventory");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const ids = new Set(locations.filter((l) => !sp.loc || l.id === sp.loc).map((l) => l.id));
  const soon = addDays(new Date().toISOString().slice(0, 10), 45);
  const flag = (i: (typeof db.inventory)[number]) => (i.onHand <= i.reorderAt ? 0 : i.expires && i.expires <= soon ? 1 : 2);
  const items = db.inventory.filter((i) => ids.has(i.locationId)).sort((a, b) => flag(a) - flag(b) || a.name.localeCompare(b.name));
  const back = sp.loc ? `/inventory?loc=${sp.loc}` : "/inventory";
  return (
    <>
      <Header title="Inventory" sub={`${money(items.reduce((a, i) => a + i.onHand * i.unitCost, 0))} on the shelf at cost · problems first`}><LocationFilter locations={locations} value={sp.loc} /></Header>
      <Flash sp={sp} />
      <section className="card scroll">
        <table>
          <thead><tr><th>Item</th><th>Location</th><th>Status</th><th>On hand</th><th className="n">Reorder at</th><th>Expires</th><th className="n">Value</th></tr></thead>
          <tbody>{items.map((i) => (
            <tr key={i.id}>
              <td>{i.name}</td><td>{locName(db, i.locationId)}</td>
              <td>{flag(i) === 0 ? <span className="tag warning">! Reorder</span> : flag(i) === 1 ? <span className="tag watch">○ Expiring</span> : <span className="tag good">✓ OK</span>}</td>
              <td><form action={updateInventory} className="inline"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} />
                <input name="onHand" type="number" min="0" defaultValue={i.onHand} style={{ width: 90 }} aria-label={`${i.name} on hand`} /> {i.unit} <button className="ghost">Save</button></form></td>
              <td className="n">{i.reorderAt}</td><td>{i.expires ?? "None"}</td><td className="n">{money(i.onHand * i.unitCost)}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
    </>
  );
}
