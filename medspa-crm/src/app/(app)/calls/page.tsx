import { canSeeLocation, requireArea, visibleLocations } from "@/lib/auth";
import { fmtDay, fmtTime } from "@/lib/time";
import { label, pct } from "@/lib/format";
import { Avatar, Header, Kpi, LocationFilter, locName, type Search } from "@/components/ui";

export default async function Calls({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("calls");
  const sp = await searchParams;
  // Calls with no matched location are visible to the owner and to front desks, so none get lost.
  const calls = db.calls
    .filter((c) => (c.locationId ? canSeeLocation(user, c.locationId) : true) && (!sp.loc || c.locationId === sp.loc))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const n = (o: string) => calls.filter((c) => c.outcome === o).length;
  return (
    <>
      <Header title="Voice calls" sub="Every call your agent reports, newest first"><LocationFilter locations={visibleLocations(db, user)} value={sp.loc} /></Header>
      <div className="grid">
        <Kpi k="Calls" v={calls.length} sub="all time in this demo" />
        <Kpi k="Booked on the call" v={pct(n("booked") / (calls.length || 1))} sub={`${n("booked")} bookings`} />
        <Kpi k="Need a human" v={n("callback") + n("missed")} sub={`${n("callback")} callbacks · ${n("missed")} missed`} />
        <Kpi k="Talk time" v={`${Math.round(calls.reduce((a, c) => a + c.durationSec, 0) / 60)}m`} sub="handled by the agent" />
      </div>
      <section className="card scroll">
        <table>
          <thead><tr><th>When</th><th>Caller</th><th>Location</th><th>Outcome</th><th>Summary</th><th className="n">Length</th></tr></thead>
          <tbody>{calls.slice(0, 100).map((c) => (
            <tr key={c.id}>
              <td>{fmtDay(c.startedAt)}<div className="small muted">{fmtTime(c.startedAt, "America/New_York")} ET</div></td>
              <td><div className="who"><Avatar name={c.callerName ?? "? ?"} /><div><b>{c.callerName ?? "Unknown"}</b><div className="small muted">{c.phone}</div></div></div></td>
              <td>{locName(db, c.locationId)}</td>
              <td><span className={`tag ${c.outcome === "booked" ? "good" : c.outcome === "missed" ? "critical" : c.outcome === "callback" ? "warning" : "watch"}`}>{label(c.outcome)}</span>{c.disposition && <small style={{ display: "block" }}>{c.disposition.replaceAll("_", " ")}</small>}</td>
              <td>{c.summary}
                {c.transcript && <details><summary className="small">Transcript</summary><pre>{c.transcript}</pre></details>}
                {c.recordingUrl && <div className="small"><a href={c.recordingUrl} target="_blank" rel="noreferrer">Recording</a></div>}
              </td>
              <td className="n">{Math.floor(c.durationSec / 60)}:{String(c.durationSec % 60).padStart(2, "0")}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
    </>
  );
}
