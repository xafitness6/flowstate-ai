import { requireArea, visibleLocations } from "@/lib/auth";
import { addStaff, updateStaff } from "@/lib/actions";
import { label } from "@/lib/format";
import { Flash, Header, LocationFilter, locName, type Search } from "@/components/ui";

export default async function Team({ searchParams }: { searchParams: Search }) {
  const { db, user } = await requireArea("team");
  const sp = await searchParams;
  const locations = visibleLocations(db, user);
  const ids = new Set(locations.filter((l) => !sp.loc || l.id === sp.loc).map((l) => l.id));
  const team = db.staff.filter((s) => s.locationIds.some((l) => ids.has(l)));
  const roles = user.role === "owner" ? ["provider", "front_desk", "manager", "owner"] : ["provider", "front_desk"];
  const manages = (s: (typeof team)[number]) => s.id !== user.id && (user.role === "owner" || s.role === "provider" || s.role === "front_desk");
  const back = sp.loc ? `/team?loc=${sp.loc}` : "/team";
  return (
    <>
      <Header title="Team" sub={`${team.filter((s) => s.active).length} active`}><LocationFilter locations={locations} value={sp.loc} /></Header>
      <Flash sp={sp} />
      <details className="card"><summary>Add an employee</summary>
        <form action={addStaff} className="row" style={{ marginTop: 10 }}>
          <input type="hidden" name="back" value={back} />
          <input name="name" placeholder="Full name" required /><input name="email" type="email" placeholder="Work email" required /><input name="title" placeholder="Job title" />
          <select name="role" aria-label="Role">{roles.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select>
          <input name="password" type="password" placeholder="Temporary password (10+)" minLength={10} required autoComplete="new-password" />
          <label>License expires <input type="date" name="licenseExpires" /></label>
          <div style={{ width: "100%" }}>{locations.map((l) => <label key={l.id} style={{ marginRight: 14 }}><input type="checkbox" name="locationIds" value={l.id} /> {l.name}</label>)}</div>
          <button>Add employee</button>
        </form>
      </details>
      <section className="card scroll">
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>Location</th><th>License expires</th><th>Status</th><th /></tr></thead>
          <tbody>{team.map((s) => (
            <tr key={s.id}>
              <td><strong>{s.name}</strong><div className="small muted">{s.email}</div></td>
              <td>{s.title}<div className="small muted">{label(s.role)}</div></td>
              <td>{s.locationIds.length > 1 ? `${s.locationIds.length} locations` : locName(db, s.locationIds[0])}</td>
              <td>{s.role === "provider" && manages(s) ? (
                <form action={updateStaff} className="inline"><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={back} />
                  <input type="date" name="licenseExpires" defaultValue={s.licenseExpires} aria-label={`License date for ${s.name}`} /><button className="ghost">Save</button></form>
              ) : s.licenseExpires ?? "None"}</td>
              <td><span className={`tag ${s.active ? "good" : "watch"}`}>{s.active ? "Active" : "Inactive"}</span></td>
              <td>{manages(s) && (
                <form action={updateStaff}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={back} />
                  <button className="ghost" name="toggle" value="1">{s.active ? "Deactivate" : "Reactivate"}</button></form>
              )}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
    </>
  );
}
