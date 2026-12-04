"use client";
import { useId, useState } from "react";

type Pt = { label: string; value: number; tip?: string };

export function LuxAreaChart({ data, color = "#8fb3ff", height = 220, unit, format, refLine }: {
  data: Pt[]; color?: string; height?: number; unit?: string;
  format?: (v: number) => string; refLine?: { value: number; label: string };
}) {
  const id = useId().replace(/[^\w-]/g, "");
  const [hi, setHi] = useState<number | null>(null);
  const W = 640, H = height, pl = 40, pr = 12, pt = 14, pb = 24;
  const f = format ?? ((v: number) => String(Math.round(v * 100) / 100));
  if (!data.length) return null;

  const vals = data.map((d) => d.value).concat(refLine ? [refLine.value] : []);
  const max = Math.max(...vals, 0.0001) * 1.1;
  const n = data.length;
  const x = (i: number) => pl + (n === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (n - 1));
  const y = (v: number) => pt + (1 - v / max) * (H - pt - pb);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)},${H - pb} L${x(0).toFixed(1)},${H - pb} Z`;
  const ticks = [0, 0.5, 1].map((t) => t * max);
  const step = Math.max(1, Math.ceil(n / 8));
  const h = hi !== null ? data[hi] : null;

  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: H, display: "block" }} role="img" aria-label={unit}
        onMouseLeave={() => setHi(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHi(Math.min(n - 1, Math.max(0, Math.round(((px - pl) / (W - pl - pr)) * (n - 1)))));
        }}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" /><stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.08)" />
            <text x={pl - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="rgba(255,255,255,.5)">{f(t)}</text>
          </g>
        ))}
        {refLine && (
          <g>
            <line x1={pl} x2={W - pr} y1={y(refLine.value)} y2={y(refLine.value)} stroke={color} strokeDasharray="4 4" opacity=".6" />
            <text x={W - pr} y={y(refLine.value) - 4} textAnchor="end" fontSize="10" fill={color}>{refLine.label}</text>
          </g>
        )}
        <path d={area} fill={`url(#g${id})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => i % step === 0 && (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="rgba(255,255,255,.5)">{d.label}</text>
        ))}
        {hi !== null && h && (
          <g>
            <line x1={x(hi)} x2={x(hi)} y1={pt} y2={H - pb} stroke="rgba(255,255,255,.25)" />
            <circle cx={x(hi)} cy={y(h.value)} r="4" fill={color} />
          </g>
        )}
      </svg>
      {h && hi !== null && (
        <div className="tip" style={{ position: "absolute", top: 4, left: `${Math.min(75, Math.max(0, (x(hi) / W) * 100 - 10))}%`, pointerEvents: "none", fontSize: 12, padding: "6px 10px" }}>
          <b>{f(h.value)}{unit ? ` ${unit}` : ""}</b>
          {h.tip && <div className="muted">{h.tip}</div>}
        </div>
      )}
    </div>
  );
}
