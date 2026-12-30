"use client";
import { useState } from "react";
import { money } from "@/lib/format";

export function RevenueChart({ data }: { data: { label: string; value: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const shown = data[active ?? data.length - 1];
  return (
    <div>
      <p className="muted" aria-live="polite">
        7 days from {shown.label}: <strong>{money(shown.value)}</strong> · peak {money(max)}
      </p>
      <div className="chart" onMouseLeave={() => setActive(null)}>
        {data.map((d, i) => (
          <button key={d.label} type="button" aria-label={`${d.label}: ${money(d.value)}`} title={`${d.label}: ${money(d.value)}`}
            onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)}>
            <i style={{ height: `${(d.value / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="axis"><span>{data[0].label}</span><span>{data[data.length - 1].label}</span></div>
    </div>
  );
}
