"use client";
import { useId, useState, type ReactNode } from "react";
import { OUTCOME_LABEL } from "@/lib/api";

const P: Record<string, string> = {
  overview: "M3 12l9-8 9 8M5 10v10h14V10",
  ship: "M3 17l2 4h14l2-4M5 17V9h14v8M9 9V5h6v4",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  supplier: "M4 20c0-4 4-6 8-6s8 2 8 6M12 11a4 4 0 100-8 4 4 0 000 8",
  rules: "M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h4",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  check: "M5 12l5 5 9-11",
  shield: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z",
  clock: "M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18",
  send: "M4 12l16-8-6 16-3-7z",
  refresh: "M20 11a8 8 0 10-2 6M20 5v6h-6",
  chev: "M15 6l-6 6 6 6",
  x: "M6 6l12 12M18 6L6 18",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14M20 20l-4-4",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11",
  home: "M10 14L21 3M15 3h6v6M19 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h6",
};
export function Icon({ name }: { name: keyof typeof P | string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round"><path d={P[name]} /></svg>;
}
export const IcoBox = ({ name }: { name: string }) => <span className="ico"><Icon name={name} /></span>;

export const Eyebrow = ({ children }: { children: ReactNode }) => <span className="eyebrow">{children}</span>;

export function VerdictPill({ status }: { status: string }) {
  return <span className={`pill ${status}`}><i aria-hidden="true" />{OUTCOME_LABEL[status] ?? status}</span>;
}

function path(values: number[], w: number, h: number, pad = 2) {
  const max = Math.max(...values, 1), min = Math.min(...values, 0), span = max - min || 1;
  return values.map((v, i) => `${i ? "L" : "M"}${(i / Math.max(values.length - 1, 1)) * w},${h - pad - ((v - min) / span) * (h - pad * 2)}`).join(" ");
}

const svgId = (id: string) => id.replace(/[^\w-]/g, "");

export function Sparkline({ values, color }: { values: number[]; color: string }) {
  const id = svgId(useId());
  const v = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  const d = path(v, 120, 34);
  return (
    <svg viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.3" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L120,34 L0,34 Z`} fill={`url(#${id})`} />
      <path d={d} stroke={color} strokeWidth="1.6" fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Extruded bar chart: blue bars, latest bar in orange, dashed median line, pill tags. Hover or focus a bar for its card. */
export function BarChart3D({ values, labels, details, unit }: { values: number[]; labels: string[]; details?: string[]; unit: string }) {
  const id = svgId(useId());
  const [hi, setHi] = useState<number | null>(null);
  if (values.length < 2) return <p className="empty">Not enough runs yet to chart.</p>;
  const W = 600, H = 230, top = 40, left = 36, right = 14, base = H - 24;
  const n = values.length, max = Math.max(...values) * 1.12 || 1;
  const slot = (W - left - right) / n, bw = Math.max(slot * 0.58, 3), dep = Math.min(10, bw * 0.45), lift = dep * 0.6;
  const y = (v: number) => base - (v / max) * (base - top);
  const med = [...values].sort((a, b) => a - b)[Math.floor(n / 2)];
  const fast = values.indexOf(Math.min(...values)), step = Math.ceil(n / 10);
  const bx = (i: number) => left + i * slot + (slot - bw) / 2;
  const grad = (key: string, a: string, b: string, c: string) => (
    <linearGradient id={`${id}${key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset="0.55" stopColor={b} /><stop offset="1" stopColor={c} /></linearGradient>);
  // shortcut: pill width estimated from character count of the 10px mono font
  const pill = (cx: number, cy: number, text: string, color: string, anchor: "mid" | "end") => {
    const w = text.length * 6.2 + 16, x0 = anchor === "end" ? cx - w : cx - w / 2;
    return (<g pointerEvents="none"><rect x={x0} y={cy - 12} width={w} height={18} rx={9} fill="rgba(11,12,14,0.88)" stroke={color} strokeOpacity="0.55" />
      <text x={x0 + w / 2} y={cy + 1} textAnchor="middle" fill={color} fontSize="10" fontFamily="var(--mono)">{text}</text></g>);
  };
  return (
    <div className="chartwrap">
    <div className="legend" aria-hidden="true"><span><i className="b" />run</span><span><i className="o" />latest</span><span><i className="d" />median</span></div>
    <svg className={`chart3d${hi !== null ? " dim" : ""}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bar chart in ${unit}, median ${med}`} style={{ width: "100%", height: "auto" }}>
      <defs>
        {grad("b", "#8fb3ff", "#3d6fe8", "#1b3480")}
        {grad("o", "#ffbf8f", "#f07a2e", "#a8481a")}
        <filter id={`${id}s`} x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      {[0, 0.5, 1].map((g) => (
        <g key={g}>
          <line x1={left} x2={W - right} y1={y(max * g / 1.12)} y2={y(max * g / 1.12)} stroke="rgba(255,255,255,0.06)" />
          <text x={left - 8} y={y(max * g / 1.12) + 4} textAnchor="end" fill="rgba(243,240,232,0.4)" fontSize="10" fontFamily="var(--mono)">{Math.round(max * g / 1.12)}</text>
        </g>))}
      <polygon points={`${left},${base} ${W - right},${base} ${W - right + dep},${base - lift} ${left + dep},${base - lift}`} fill="rgba(255,255,255,0.035)" />
      <rect x={left} y={base - 4} width={W - left - right} height="14" rx="7" fill="rgba(61,111,232,0.35)" filter={`url(#${id}s)`} />
      {values.map((v, i) => {
        const x = bx(i), yt = y(v), last = i === n - 1;
        return (
          <g key={i} className={`b${last ? " last" : ""}${hi === i ? " on" : ""}`} style={{ animationDelay: `${Math.min(i * 25, 600)}ms` }}
            tabIndex={0} aria-label={`${labels[i]}: ${v} ${unit}`}
            onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} onFocus={() => setHi(i)} onBlur={() => setHi(null)}>
            <polygon points={`${x + bw},${yt} ${x + bw + dep},${yt - lift} ${x + bw + dep},${base - lift} ${x + bw},${base}`} fill={last ? "#7a3412" : "#142a66"} />
            <rect x={x} y={yt} width={bw} height={base - yt} fill={`url(#${id}${last ? "o" : "b"})`} />
            <polygon points={`${x},${yt} ${x + dep},${yt - lift} ${x + bw + dep},${yt - lift} ${x + bw},${yt}`} fill={last ? "#ffd2b0" : "#b9cfff"} />
            {(i % step === 0 || last) && <text x={x + bw / 2} y={H - 6} textAnchor="middle" fill={last ? "#FF9F62" : "rgba(243,240,232,0.45)"} fontSize="10" fontFamily="var(--mono)">#{i + 1}</text>}
          </g>);
      })}
      <line x1={left} x2={W - right} y1={y(med)} y2={y(med)} stroke="#FF9F62" strokeDasharray="4 5" strokeOpacity="0.8" pointerEvents="none" />
      {pill(W - right, y(med), `median ${med}`, "#FF9F62", "end")}
      {pill(bx(fast) + (bw + dep) / 2, y(values[fast]) - lift - 14, `fastest ${values[fast]}`, "#b9cfff", "mid")}
      {fast !== n - 1 && pill(bx(n - 1) + (bw + dep) / 2, y(values[n - 1]) - lift - 14, `latest ${values[n - 1]}`, "#FF9F62", "mid")}
    </svg>
    {hi !== null && (
      <div className={`tipcard${hi === n - 1 ? " o" : ""}`} style={{ left: `${((bx(hi) + bw / 2) / W) * 100}%`, top: `calc(${(y(values[hi]) / H) * 100}% + 18px)` }}>
        <b>{labels[hi]}</b><div className="tv">{values[hi]} <small style={{ display: "inline" }}>{unit}</small></div>
        <small>run #{hi + 1}{details?.[hi] ? ` · ${details[hi]}` : ""}</small>
      </div>)}
    </div>
  );
}

export function Donut({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return <p className="empty">No verdicts yet.</p>;
  const r = 52, c = 2 * Math.PI * r;
  let acc = 0;
  const arcs = parts.filter((p) => p.value).map((p) => { const len = (p.value / total) * c, a = { ...p, len, off: -acc }; acc += len; return a; });
  const ring = (dy: number, op: number) => arcs.map((a) => <circle key={a.label + dy} cx="70" cy={70 + dy} r={r} fill="none" stroke={a.color} strokeOpacity={op}
    strokeWidth="14" strokeDasharray={`${a.len} ${c - a.len}`} strokeDashoffset={a.off} transform={`rotate(-90 70 ${70 + dy})`} />);
  return (
    <div className="row" style={{ gap: 26 }}>
      <svg className="donut3d" viewBox="0 0 140 150" width="140" height="150" role="img" aria-label="Verdict distribution">
        <ellipse cx="70" cy="138" rx="48" ry="6" fill="rgba(0,0,0,0.55)" style={{ filter: "blur(5px)" }} />
        <circle cx="70" cy="76" r={r} fill="none" stroke="rgba(0,0,0,0.6)" strokeWidth="14" />
        {ring(6, 0.45)}
        <circle cx="70" cy="70" r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="14" />
        {ring(0, 1)}
        <circle cx="70" cy="70" r={r - 6} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
        <text x="70" y="76" textAnchor="middle" fill="#F3F0E8" fontSize="22" fontFamily="var(--mono)">{total}</text>
      </svg>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
        {parts.map((p) => <li key={p.label} className="row" style={{ gap: 10 }}><span className="dot" style={{ background: p.color, animation: "none" }} />
          <span className="label" style={{ color: "var(--ivory-2)" }}>{p.label}</span><span className="mono">{p.value}</span></li>)}
      </ul>
    </div>
  );
}

export function Kpi({ label, value, series, color }: { label: string; value: ReactNode; series: number[]; color: string }) {
  return <div className="glass lift kpi rise"><div className="label">{label}</div><div className="v">{value}</div><Sparkline values={series} color={color} /></div>;
}

export const STATUS_COLOR = { clear: "#6FA582", fix_first: "#F07A2E", hold_risk: "#C0392B", neutral: "rgba(243,240,232,0.5)" };
