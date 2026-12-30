import { requireArea, visibleLocations } from "@/lib/auth";
import { addLead, moveLead } from "@/lib/actions";
import { label, money } from "@/lib/format";
import { DragBoard } from "@/components/DragBoard";
import { Avatar, Flash, Header, LocationFilter, locName, type Search } from "@/components/ui";

const STAGES = ["new", "contacted", "consult_booked", "won", "lost"] as const;

export default async function Leads({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("leads");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const ids = new Set(locations.filter((l) => !sp.loc || l.id === sp.loc).map((l) => l.id));
  const leads = db.leads.filter((l) => ids.has(l.locationId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const back = sp.loc ? `/leads?loc=${sp.loc}` : "/leads";
  return (
    <>
      <Header title="Lead pipeline" sub="Drag a card to move it, or use the menu on the card"><LocationFilter locations={locations} value={sp.loc} /></Header>
      <Flash sp={sp} />
      <details className="card"><summary>Add a lead</summary>
        <form action={addLead} className="row" style={{ marginTop: 10 }}>
          <input type="hidden" name="back" value={back} />
          <input name="name" placeholder="Name" required /><input name="phone" placeholder="Phone" required /><input name="interest" placeholder="Interested in" />
          <input name="source" placeholder="Source" /><input name="value" type="number" min="0" defaultValue={500} aria-label="Estimated value" />
          <select name="locationId" aria-label="Location">{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <button>Add</button>
        </form>
      </details>
      <DragBoard action={moveLead} fields={{ back }} targetName="stage">
      <div className="kanban">
        {STAGES.map((stage) => {
          const col = leads.filter((l) => l.stage === stage);
          return (
            <div className="lane" key={stage} data-drop={stage}>
              <h3>{label(stage)} <span className="small muted">{col.length} · {money(col.reduce((a, l) => a + l.value, 0))}</span></h3>
              {col.slice(0, 25).map((l) => (
                <div className="card" key={l.id} data-drag={l.id}>
                  <div className="who"><Avatar name={l.name} /><div style={{ minWidth: 0 }}><b>{l.name}</b><div className="small accent">{l.interest}</div></div></div>
                  <div className="small muted">{l.phone}<br />{locName(db, l.locationId)} · {l.source} · {money(l.value)}<br />{Math.max(0, Math.floor((Date.now() - Date.parse(l.createdAt)) / 86_400_000))} days old</div>
                  <form action={moveLead} className="inline">
                    <input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={back} />
                    <select name="stage" defaultValue={l.stage} aria-label={`Stage for ${l.name}`}>{STAGES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
                    <button className="ghost">Move</button>
                  </form>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      </DragBoard>
    </>
  );
}
