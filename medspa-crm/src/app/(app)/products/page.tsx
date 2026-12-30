import { requireArea, visibleLocations } from "@/lib/auth";
import { addStock } from "@/lib/clinic-actions";
import { money } from "@/lib/format";
import { isShort, ledger, type Line } from "@/lib/stock";
import { Bars, Flash, Header, Kpi, LocationFilter, locName, type Search } from "@/components/ui";

export default async function Products({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("products");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const ids = new Set(locations.filter((l) => !sp.loc || l.id === sp.loc).map((l) => l.id));
  const lines = ledger(db, ids);
  const sum = (l: Line[], f: (x: Line) => number) => l.reduce((a, x) => a + f(x), 0);
  const short = lines.filter(isShort).sort((a, b) => a.gap * a.product.cost - b.gap * b.product.cost);
  const rows = db.products.map((p) => {
    const mine = lines.filter((l) => l.product.id === p.id);
    const out = sum(mine, (l) => l.used + l.sold);
    const perDay = out / 30;
    return {
      p, spend: sum(mine, (l) => l.spend), bought: sum(mine, (l) => l.bought), used: sum(mine, (l) => l.used), sold: sum(mine, (l) => l.sold),
      wasted: sum(mine, (l) => l.wasted), onHand: sum(mine, (l) => l.counted), gap: sum(mine, (l) => l.gap), revenue: sum(mine, (l) => l.revenue),
      profit: sum(mine, (l) => l.revenue - l.sold * p.cost), days: perDay ? Math.floor(sum(mine, (l) => l.counted) / perDay) : null,
    };
  }).sort((a, b) => b.onHand * b.p.cost - a.onHand * a.p.cost);
  const n = (v: number) => Math.round(v * 10) / 10;
  const back = <input type="hidden" name="back" value={sp.loc ? `/products?loc=${sp.loc}` : "/products"} />;
  return (
    <>
      <Header title="Products" sub="Everything bought, used, sold and wasted · last 30 days">
        <LocationFilter locations={locations} value={sp.loc} />
      </Header>
      <Flash sp={sp} />
      <div className="grid">
        <Kpi k="Bought" v={money(sum(lines, (l) => l.spend))} sub="at cost" />
        <Kpi k="On the shelf" v={money(sum(lines, (l) => l.counted * l.product.cost))} sub="at cost" />
        <Kpi k="Retail sales" v={money(sum(lines, (l) => l.revenue))} sub={`${money(sum(lines, (l) => l.revenue - l.sold * l.product.cost))} gross profit`} />
        <Kpi k="Wasted" v={money(sum(lines, (l) => l.wasted * l.product.cost))} sub="logged waste at cost" />
        <Kpi k="Unaccounted for" v={money(-sum(short, (l) => l.gap * l.product.cost))} sub={`${short.length} shelves short`} />
      </div>
      <div className="two">
        <section className="card scroll">
          <h2>Stock that does not add up</h2>
          {!short.length ? <p className="muted">Every shelf matches.</p> : (
            <table><thead><tr><th>Product</th><th>Location</th><th className="n">Should be</th><th className="n">Counted</th><th className="n">Missing</th></tr></thead>
              <tbody>{short.map((l) => <tr key={l.locationId + l.product.id}><td>{l.product.name}</td><td>{locName(db, l.locationId)}</td><td className="n">{n(l.expected)}</td><td className="n">{n(l.counted)}</td>
                <td className="n"><span className="tag critical">{n(-l.gap)} {l.product.unit} · {money(-l.gap * l.product.cost)}</span></td></tr>)}</tbody></table>
          )}
          <p className="small muted">Should be = count at {lines[0]?.since ?? "start"} + bought − used − sold − wasted.</p>
        </section>
        <section className="card">
          <h2>Retail best sellers</h2>
          <Bars rows={rows.filter((r) => r.p.kind === "retail").map((r) => ({ name: r.p.name, value: r.revenue })).sort((a, b) => b.value - a.value)} />
        </section>
      </div>
      <section className="card scroll">
        <h2>All products</h2>
        <table>
          <thead><tr><th>Product</th><th>Type</th><th className="n">Spent</th><th className="n">Bought</th><th className="n">Used</th><th className="n">Sold</th><th className="n">Wasted</th><th className="n">On hand</th><th className="n">Gap</th><th className="n">Days left</th><th className="n">Retail profit</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.p.id}><td><b>{r.p.name}</b><div className="small muted">{r.p.vendor} · per {r.p.unit.replace(/s$/, "")} {money(r.p.cost)}</div></td><td>{r.p.kind}</td>
              <td className="n">{money(r.spend)}</td><td className="n">{n(r.bought)}</td><td className="n">{n(r.used)}</td><td className="n">{n(r.sold)}</td><td className="n">{n(r.wasted)}</td><td className="n">{n(r.onHand)}</td>
              <td className="n">{r.gap < 0 ? <span className="tag critical">{n(r.gap)}</span> : n(r.gap)}</td><td className="n">{r.days ?? "No use"}</td><td className="n">{r.p.kind === "retail" ? money(r.profit) : ""}</td></tr>
          ))}</tbody>
        </table>
      </section>
      <section className="card">
        <h2>Record stock</h2>
        <form action={addStock} className="row">{back}
          <select name="kind" aria-label="What happened"><option value="purchase">Received a purchase</option><option value="sale">Retail sale</option><option value="waste">Waste</option></select>
          <select name="locationId" aria-label="Location" defaultValue={sp.loc}>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <select name="productId" aria-label="Product">{db.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <input name="qty" type="number" min="0.1" step="0.1" placeholder="Quantity" aria-label="Quantity" required />
          <input name="unitCost" type="number" min="0" step="0.01" placeholder="Unit cost (purchase)" aria-label="Unit cost" />
          <input name="lot" placeholder="Lot (purchase)" aria-label="Lot number" />
          <input name="expires" type="date" aria-label="Expiry date" />
          <input name="note" placeholder="Reason (waste)" aria-label="Reason" />
          <button>Save</button>
        </form>
      </section>
    </>
  );
}
