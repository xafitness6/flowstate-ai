"use client";
import { useState } from "react";

const AREAS: [string, number, number][] = [
  ["Forehead", 100, 52], ["Glabella", 100, 86], ["Left crow's feet", 48, 104], ["Right crow's feet", 152, 104],
  ["Left under eye", 72, 122], ["Right under eye", 128, 122], ["Left cheek", 58, 156], ["Right cheek", 142, 156],
  ["Nose", 100, 134], ["Lips", 100, 180], ["Left jaw", 62, 196], ["Right jaw", 138, 196], ["Chin", 100, 212],
];

/** Tap a spot on the face, then enter how much went there. */
export function FaceMap({ unit }: { unit: string }) {
  const [used, setUsed] = useState<Record<string, number>>({});
  const list = Object.entries(used).map(([area, units]) => ({ area, units }));
  const total = list.reduce((a, x) => a + (x.units || 0), 0);
  return (
    <div className="facemap">
      <input type="hidden" name="areas" value={JSON.stringify(list)} />
      <svg viewBox="0 0 200 250" role="group" aria-label="Face map">
        <path d="M100 12c48 0 76 36 76 92 0 66-40 130-76 130S24 170 24 104c0-56 28-92 76-92z" fill="none" stroke="var(--line)" strokeWidth="2" />
        <path d="M62 101q12-7 26 0M112 101q14-7 26 0M84 180q16 8 32 0" fill="none" stroke="var(--muted)" strokeWidth="1.5" />
        {AREAS.map(([name, x, y]) => (
          <g key={name} role="button" tabIndex={0} aria-label={name} aria-pressed={name in used} style={{ cursor: "pointer" }}
            onClick={() => setUsed((u) => (name in u ? u : { ...u, [name]: unit === "units" ? 4 : 0.5 }))}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as SVGGElement).dispatchEvent(new MouseEvent("click", { bubbles: true })); } }}>
            <title>{name}</title>
            <circle cx={x} cy={y} r="11" fill={name in used ? "var(--accent)" : "var(--surface2)"} stroke="var(--accent)" />
            {name in used && <text x={x} y={y + 4} textAnchor="middle" fontSize="10" fill="var(--accent-ink)">{used[name]}</text>}
          </g>
        ))}
      </svg>
      <div>
        {!list.length && <p className="muted">Tap the face to add an area.</p>}
        {list.map((x) => (
          <div className="row" key={x.area}>
            <span style={{ flex: 1 }}>{x.area}</span>
            <input type="number" min="0.1" step="0.1" value={x.units || ""} aria-label={`${x.area} amount`} style={{ width: 80 }} onChange={(e) => setUsed((u) => ({ ...u, [x.area]: Number(e.target.value) }))} />
            <button type="button" className="ghost" aria-label={`Remove ${x.area}`} onClick={() => setUsed((u) => Object.fromEntries(Object.entries(u).filter(([k]) => k !== x.area)))}>✕</button>
          </div>
        ))}
        {!!list.length && <p><b>Total {Math.round(total * 100) / 100}</b></p>}
      </div>
    </div>
  );
}

/** Shrinks a photo in the browser so only a small JPEG is uploaded. */
export function PhotoInput({ name, label }: { name: string; label: string }) {
  const [data, setData] = useState("");
  async function pick(file?: File) {
    if (!file) return setData("");
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 900 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = img.width * scale; c.height = img.height * scale;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    setData(c.toDataURL("image/jpeg", 0.8));
  }
  return (
    <label className="photo">{label}
      <input type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0])} />
      <input type="hidden" name={name} value={data} />
      {data && <img src={data} alt={`${label} preview`} />}
    </label>
  );
}
