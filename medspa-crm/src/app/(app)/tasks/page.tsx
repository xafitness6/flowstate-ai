import { canSeeLocation, requireArea, visibleLocations } from "@/lib/auth";
import { addTask, completeTask } from "@/lib/actions";
import { fmtDay } from "@/lib/time";
import { Flash, Header, locName, names, type Search } from "@/components/ui";

export default async function Tasks({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("tasks");
  const locations = visibleLocations(db, user);
  const staff = names(db.staff);
  const tasks = db.tasks
    .filter((t) => !t.done && (t.assigneeId === user.id || user.role === "owner" || (user.role !== "provider" && canSeeLocation(user, t.locationId))))
    .sort((a, b) => a.due.localeCompare(b.due));
  const team = db.staff.filter((s) => s.active && s.locationIds.some((l) => locations.some((x) => x.id === l)));
  return (
    <>
      <Header title="Tasks" sub={`${tasks.length} open, oldest first`} />
      <Flash sp={await searchParams} />
      <form action={addTask} className="row card">
        <input type="hidden" name="back" value="/tasks" />
        <input name="title" placeholder="What needs doing?" required style={{ flex: 1, minWidth: 220 }} />
        <select name="locationId" aria-label="Location">{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
        <select name="assigneeId" aria-label="Assign to"><option value="">Unassigned</option>{team.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.title} · {locName(db, s.locationIds[0])}</option>)}</select>
        <input type="date" name="due" aria-label="Due date" />
        <button>Add task</button>
      </form>
      <section className="card scroll">
        <table>
          <thead><tr><th>Task</th><th>Location</th><th>Assigned</th><th>Due</th><th /></tr></thead>
          <tbody>{tasks.map((t) => (
            <tr key={t.id}>
              <td>{t.title}<div className="small muted">{t.phone} {t.source === "voice_agent" && "· from voice agent"}</div></td>
              <td>{locName(db, t.locationId)}</td><td>{t.assigneeId ? staff.get(t.assigneeId) : "Unassigned"}</td><td>{fmtDay(t.due)}</td>
              <td><form action={completeTask}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="back" value="/tasks" /><button className="ghost">Done</button></form></td>
            </tr>
          ))}</tbody>
        </table>
        {!tasks.length && <p className="good">✓ All clear.</p>}
      </section>
    </>
  );
}
