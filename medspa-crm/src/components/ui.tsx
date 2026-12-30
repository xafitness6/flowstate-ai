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
        <span>{r.name}</span><span className="track"><i style={{ width: `${(r.value / max) * 100}%` }} /></span><span className="right">{money(r.value)}</span>
      </div>
    ))}</div>
  );
}

export const names = <T extends { id: string; name: string }>(list: T[]) => new Map(list.map((x) => [x.id, x.name]));
export const locName = (db: DB, id?: string) => db.locations.find((l) => l.id === id)?.name ?? "None";

export const Avatar = ({ name, lg }: { name: string; lg?: boolean }) => (
  <span className={lg ? "avatar lg" : "avatar"} aria-hidden="true">{name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
);

export function Spark({ values }: { values: number[] }) {
  const max = Math.max(...values, 1), min = Math.min(...values);
  const y = (v: number) => 30 - ((v - min) / (max - min || 1)) * 26;
  const line = values.map((v, i) => `${(i / (values.length - 1 || 1)) * 100},${y(v)}`).join(" ");
  return (
    <svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,34 ${line} 100,34`} fill="var(--series)" opacity=".12" />
      <polyline points={line} fill="none" stroke="var(--series)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Ring({ value, size = 64, caption }: { value: number; size?: number; caption?: string }) {
  const r = 44, c = 2 * Math.PI * r;
  const tone = value >= 0.95 ? "var(--good)" : value >= 0.85 ? "var(--warning)" : "var(--critical)";
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${Math.round(value * 100)}% ${caption ?? "of goal"}`} style={{ flex: "none" }}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--line)" strokeWidth="8" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={tone} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${Math.min(1, value) * c} ${c}`} transform="rotate(-90 50 50)" />
      <text x="50" y={caption ? 52 : 58} textAnchor="middle" fill="var(--ink)" fontSize="24" fontWeight="700">{Math.round(value * 100)}%</text>
      {caption && <text x="50" y="69" textAnchor="middle" fill="var(--muted)" fontSize="11">{caption}</text>}
    </svg>
  );
}

export function Kpi({ k, v, sub, delta, spark }: { k: string; v: React.ReactNode; sub?: string; delta?: number; spark?: number[] }) {
  return (
    <div className="card kpi">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      <div className="small muted">
        {delta !== undefined && Number.isFinite(delta) && <span className={`delta ${delta >= 0 ? "good" : "critical"}`}>{delta >= 0 ? "▲" : "▼"} {Math.abs(Math.round(delta * 100))}% </span>}
        {sub}
      </div>
      {spark && <Spark values={spark} />}
    </div>
  );
}
