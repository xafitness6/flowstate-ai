import { requireArea, visibleLocations } from "@/lib/auth";
import { replyReview } from "@/lib/actions";
import { fmtDay } from "@/lib/time";
import { Flash, Header, Kpi, LocationFilter, locName, type Search } from "@/components/ui";

const stars = (n: number) => "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(n);

export default async function Reviews({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("reviews");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const shown = locations.filter((l) => !sp.loc || l.id === sp.loc);
  const ids = new Set(shown.map((l) => l.id));
  const all = db.reviews.filter((r) => ids.has(r.locationId));
  const need = (r: (typeof all)[number]) => (!r.reply ? (r.rating <= 3 ? 0 : 1) : 2);
  const list = [...all].sort((a, b) => need(a) - need(b) || b.at.localeCompare(a.at)).slice(0, 30);
  const avg = (rs: typeof all) => rs.reduce((a, r) => a + r.rating, 0) / (rs.length || 1);
  const back = sp.loc ? `/reviews?loc=${sp.loc}` : "/reviews";
  return (
    <>
      <Header title="Reputation" sub="Unanswered low ratings come first"><LocationFilter locations={locations} value={sp.loc} /></Header>
      <Flash sp={sp} />
      <div className="grid">
        {shown.map((l) => { const rs = all.filter((r) => r.locationId === l.id); return <Kpi key={l.id} k={l.name} v={<>{avg(rs).toFixed(1)} <span className="accent" style={{ fontSize: 22 }}>★</span></>} sub={`${rs.length} reviews · ${rs.filter((r) => !r.reply).length} unanswered`} />; })}
      </div>
      {list.map((r) => (
        <section className="card" key={r.id}>
          <div className="cardhead">
            <div><span className={r.rating <= 3 ? "critical" : "accent"} aria-label={`${r.rating} out of 5`}>{stars(r.rating)}</span> <strong>{r.author}</strong> <span className="small muted">{r.source} · {locName(db, r.locationId)} · {fmtDay(r.at)}</span></div>
            {!r.reply && <span className={`tag ${r.rating <= 3 ? "critical" : "warning"}`}>Needs reply</span>}
          </div>
          <p>{r.text}</p>
          {r.reply ? <p className="muted">↳ {r.reply}</p> : (
            <form action={replyReview} className="row"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} />
              <input name="reply" style={{ flex: 1 }} aria-label="Reply" required defaultValue={r.rating <= 3 ? "We're sorry this fell short. Please contact our spa director so we can make it right." : "Thank you for the kind words. See you soon!"} /><button>Save reply</button></form>
          )}
        </section>
      ))}
      <p className="small muted">Demo reviews. Replies are saved here; posting to Google or Yelp needs their integration.</p>
    </>
  );
}
