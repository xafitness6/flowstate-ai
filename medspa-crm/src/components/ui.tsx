import type { DB, Location } from "@/lib/types";
import { money } from "@/lib/format";

export type Search = Promise<Record<string, string | undefined>>;

export function Flash({ sp }: { sp: Record<string, string | undefined> }) {
  if (sp.error) return <div className="flash critical" role="alert">✕ {sp.error}</div>;
  if (sp.ok) return <div className="flash good" role="status">✓ {sp.ok}</div>;
  return null;
}

export function Header({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <header className="page">
      <div><h1>{title}</h1>{sub && <div className="muted">{sub}</div>}</div>
      {children}
    </header>
  );
}

export function LocationFilter({ locations, value, all = true, extra }: { locations: Location[]; value?: string; all?: boolean; extra?: React.ReactNode }) {
  return (
    <form className="row">
      {(all && locations.length > 1) || locations.length > 1 ? (
        <select name="loc" defaultValue={value ?? ""} aria-label="Location">
          {all && <option value="">All my locations</option>}
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      ) : <input type="hidden" name="loc" value={locations[0]?.id ?? ""} />}
      {extra}
      <button className="ghost">View</button>
    </form>
  );
}

export function Bars({ rows }: { rows: { name: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="muted">No completed visits yet.</p>;
  return (
    <div>{rows.map((r) => (
      <div className="hbar" key={r.name} title={`${r.name}: ${money(r.value)}`}>
        <span>{r.name}</span><span><i style={{ width: `${(r.value / max) * 100}%` }} /></span><span className="right">{money(r.value)}</span>
      </div>
    ))}</div>
  );
}

export const names = <T extends { id: string; name: string }>(list: T[]) => new Map(list.map((x) => [x.id, x.name]));
export const locName = (db: DB, id?: string) => db.locations.find((l) => l.id === id)?.name ?? "—";
