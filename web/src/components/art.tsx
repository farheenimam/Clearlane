// Illustrations drawn as inline SVG (no images to download, crisp at any size, themed to the app palette).
// Decorative only: every svg is aria-hidden unless it carries a label.
import { useId, type ReactNode } from "react";

const INK = "#1b1d22", PAPER = "#f6f3ec", MUT = "#c9c3b3", MUT2 = "#dcd6c6";
const OR = "#f07a2e", OR_L = "#ff9f62", OR_D = "#b8501c", BLUE = "#3d7bff", GRN = "#6fa582", RED = "#c0392b";
const clean = (id: string) => id.replace(/[^\w-]/g, "");

/* ---------------------------------------------------------------- deterministic "generative" helpers */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed: number): () => number {  // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PALETTES: [string, string, string][] = [  // [dark, mid, accent]: all keep white text readable
  ["#14224a", "#3d7bff", "#b9d5ff"], ["#102b54", "#2f67d8", "#c5e0ff"], ["#12345a", "#3478c8", "#d2eaff"],
  ["#1a2852", "#426bd1", "#c7d8ff"], ["#102f4a", "#2878a8", "#c5eaff"], ["#142d60", "#4b82e8", "#d8e6ff"],
];

/* ---------------------------------------------------------------- document pages (60 x 78 units) */
export type DocKind = "commercial_invoice" | "packing_list" | "bill_of_lading" | "certificate" | string;

const BARS = [1.4, 0.8, 2, 0.8, 1.2, 2.2, 0.8, 1.4, 0.8, 2, 1, 0.8, 1.6, 2, 0.8, 1.2, 0.8, 1.8, 1, 0.8];

/** One sheet of paper with content specific to the document type. Drawn in a 60x78 box. */
function Page({ type }: { type: DocKind }) {
  const rows = (ys: number[], ws: number[], fill = MUT) => ys.map((y, i) => <rect key={y} x="6" y={y} width={ws[i % ws.length]} height="2" rx="1" fill={fill} />);
  let body: ReactNode;
  if (type === "commercial_invoice") {
    body = (<>
      <rect x="6" y="20" width="22" height="3" rx="1" fill={INK} />
      <rect x="6" y="27" width="48" height="3.4" rx="1" fill={MUT2} />
      {[34, 39, 44, 49].map((y) => (<g key={y}><rect x="6" y={y} width="22" height="2" rx="1" fill={MUT} /><rect x="32" y={y} width="8" height="2" rx="1" fill={MUT} /><rect x="44" y={y} width="10" height="2" rx="1" fill={MUT} /></g>))}
      <rect x="30" y="55" width="24" height="0.8" fill={INK} />
      <rect x="36" y="58.5" width="18" height="3.4" rx="1" fill={INK} /><rect x="36" y="63.5" width="18" height="1.2" rx="0.6" fill={OR} />
      <g transform="rotate(-12 17 63)"><circle cx="17" cy="63" r="7.2" fill="none" stroke={OR} strokeWidth="1.2" opacity="0.9" />
        <path d="M13.4 63.2 l2.6 2.6 l5-5.6" fill="none" stroke={OR} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></g>
    </>);
  } else if (type === "packing_list") {
    body = (<>
      <rect x="6" y="20" width="26" height="3" rx="1" fill={INK} />
      {[0, 1, 2].flatMap((r) => [0, 1].map((c) => {
        const x = 6 + c * 25, y = 28 + r * 15;
        return (<g key={`${r}${c}`}><rect x={x} y={y} width="22" height="12" rx="1.6" fill="#e9d3b0" stroke="#c9a56b" strokeWidth="0.6" />
          <rect x={x + 9} y={y} width="4" height="12" fill="#d9b97f" /><rect x={x + 2} y={y + 7.5} width="5" height="2.4" rx="0.6" fill="#fff" opacity="0.85" /></g>);
      }))}
      <circle cx="49" cy="33" r="3.6" fill={GRN} /><path d="M47.3 33.1 l1.4 1.4 l2.6-3" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
    </>);
  } else if (type === "bill_of_lading") {
    body = (<>
      <rect x="6" y="20" width="30" height="3" rx="1" fill={INK} />
      <rect x="6" y="27" width="48" height="25" rx="2" fill="#dbe6f7" />
      <rect x="6" y="44" width="48" height="8" fill="#8fb0e6" />
      <path d="M10 43 H50 L46 48.5 H14 Z" fill={INK} />
      {[[13, 38.2, OR], [20.5, 38.2, BLUE], [28, 38.2, GRN], [20.5, 33.6, OR_L], [28, 33.6, BLUE]].map(([x, y, f]) => <rect key={`${x}${y}`} x={x as number} y={y as number} width="7" height="4.4" rx="0.6" fill={f as string} />)}
      <rect x="39" y="36.5" width="6" height="6.5" rx="0.6" fill="#fff" /><rect x="40.5" y="38" width="3" height="1.6" fill="#8fb0e6" />
      <path d="M6 46.6 q3-1.6 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.7" />
      {rows([56, 60.5], [30, 22])}
      {(() => { let x = 6; return BARS.map((w, i) => { const r = <rect key={i} x={x} y="66" width={w} height="8" fill={INK} />; x += w + 0.9; return r; }); })()}
    </>);
  } else if (type === "certificate") {
    body = (<>
      <rect x="4" y="18" width="52" height="56" rx="2" fill="none" stroke={OR} strokeWidth="0.8" />
      <rect x="6.5" y="20.5" width="47" height="51" rx="1.4" fill="none" stroke={MUT} strokeWidth="0.5" strokeDasharray="1.6 1.2" />
      <rect x="14" y="25" width="32" height="2.6" rx="1" fill={INK} /><rect x="19" y="30" width="22" height="1.6" rx="0.8" fill={MUT} />
      {rows([36, 40.5, 45], [48, 40, 44]).map((el, i) => <g key={i} transform="translate(2 0)">{el}</g>)}
      <path d="M24.5 62 l-3 10 l5-3 l3 5 l1.6-9 z" fill={OR_D} /><path d="M35.5 62 l3 10 l-5-3 l-3 5 l-1.6-9 z" fill={OR_D} />
      <circle cx="30" cy="59" r="8.4" fill={OR} /><circle cx="30" cy="59" r="5.6" fill="none" stroke="#fff" strokeWidth="0.9" />
      <path d="M27.3 59.2 l2 2 l3.8-4.2" fill="none" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </>);
  } else {
    body = (<>{rows([22, 28, 34, 40, 46, 52, 58, 64], [40, 46, 34, 44, 28, 42, 36, 24])}</>);
  }
  return (
    <g>
      <path d="M3 0 H46 L60 14 V75 a3 3 0 0 1 -3 3 H3 a3 3 0 0 1 -3 -3 V3 a3 3 0 0 1 3 -3 Z" fill={PAPER} stroke="rgba(0,0,0,0.12)" strokeWidth="0.5" />
      <path d="M46 0 V11 a3 3 0 0 0 3 3 H60 Z" fill="#ddd6c4" />
      <rect x="6" y="6" width="8" height="8" rx="2" fill={OR} /><rect x="17" y="7" width="18" height="2.2" rx="1.1" fill={INK} opacity="0.85" /><rect x="17" y="11" width="12" height="1.6" rx="0.8" fill={MUT} />
      {body}
    </g>
  );
}

/** Small paper-page thumbnail for a document row/card. `tilt` rotates it slightly, like a sheet laid on a desk. */
export function DocThumb({ type, width = 40, tilt = -4 }: { type: DocKind; width?: number; tilt?: number }) {
  return (
    <svg className="thumb" viewBox="-3 -3 66 84" width={width} height={(width * 84) / 66} aria-hidden="true" style={{ transform: `rotate(${tilt}deg)` }}>
      <Page type={type} />
    </svg>
  );
}

/** Tiny line icon per document type (filters, stat tiles). */
export function TypeGlyph({ type }: { type: DocKind }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...p}>
      {type === "commercial_invoice" && <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h7M9 16h7M9 8h2" /></>}
      {type === "packing_list" && <><path d="M12 3l8 4v10l-8 4-8-4V7z" /><path d="M4 7l8 4 8-4M12 11v10" /></>}
      {type === "bill_of_lading" && <><path d="M3 15l2 4h14l2-4z" /><path d="M7 15V9h10v6M10 9V6h4v3" /><path d="M3 21q3-1.5 6 0t6 0 6 0" /></>}
      {type === "certificate" && <><circle cx="12" cy="9" r="5" /><path d="M9 13.5L7.5 21 12 18.5 16.5 21 15 13.5M10 9l1.5 1.5L14.5 7.5" /></>}
      {!["commercial_invoice", "packing_list", "bill_of_lading", "certificate"].includes(type) && <><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h5" /></>}
    </svg>
  );
}

/* ---------------------------------------------------------------- Documents hero: three documents being scanned */
export function DocStackHero({ label, readLabel = "98% read" }: { label?: string; readLabel?: string } = {}) {
  const id = clean(useId());
  return (
    <svg viewBox="0 0 380 262" role="img" aria-label={label ?? "An invoice, a packing list and a bill of lading being scanned and read"}>
      <defs>
        <radialGradient id={`g${id}`} cx="50%" cy="55%" r="55%"><stop offset="0" stopColor={OR} stopOpacity="0.30" /><stop offset="0.6" stopColor={BLUE} stopOpacity="0.10" /><stop offset="1" stopColor={BLUE} stopOpacity="0" /></radialGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={OR_L} stopOpacity="0" /><stop offset="0.5" stopColor={OR_L} stopOpacity="0.9" /><stop offset="1" stopColor={OR_L} stopOpacity="0" /></linearGradient>
        <clipPath id={`c${id}`}><rect x="0" y="20" width="380" height="226" /></clipPath>
      </defs>
      <ellipse cx="190" cy="140" rx="180" ry="118" fill={`url(#g${id})`} />
      <ellipse cx="190" cy="246" rx="150" ry="9" fill="#000" opacity="0.35" />
      <g transform="translate(238 34) rotate(9) scale(2.2)" style={{ filter: "drop-shadow(0 8px 10px rgba(0,0,0,.55))" }}><Page type="bill_of_lading" /></g>
      <g transform="translate(150 24) rotate(2) scale(2.3)" style={{ filter: "drop-shadow(0 8px 10px rgba(0,0,0,.55))" }}><Page type="packing_list" /></g>
      <g transform="translate(56 38) rotate(-9) scale(2.3)" style={{ filter: "drop-shadow(0 8px 10px rgba(0,0,0,.55))" }}><Page type="commercial_invoice" /></g>
      <g clipPath={`url(#c${id})`}><g className="art-scan"><rect x="30" y="40" width="320" height="26" fill={`url(#s${id})`} /><rect x="30" y="52" width="320" height="1.6" fill={OR_L} /></g></g>
      <g className="art-float" style={{ animationDelay: "-1.2s" }}>
        <rect x="248" y="206" width="118" height="32" rx="16" fill="#0e0f11" fillOpacity="0.92" stroke="rgba(255,255,255,0.14)" />
        <circle cx="266" cy="222" r="5" fill={GRN} /><path d="M263.6 222.2 l1.8 1.8 l3.2-3.6" fill="none" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        <text x="278" y="226" fill="#f3f0e8" fontSize="11.5" fontFamily="var(--mono)">{readLabel}</text>
      </g>
      <g className="art-float"><circle cx="44" cy="64" r="15" fill="#0e0f11" fillOpacity="0.92" stroke={OR} strokeWidth="1.4" /><path d="M37.5 64.4 l4.2 4.2 l8.6-9.4" fill="none" stroke={OR_L} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></g>
      <g className="art-float" style={{ animationDelay: "-2.2s" }}>
        <circle cx="318" cy="92" r="22" fill={OR} fillOpacity="0.1" stroke={OR_L} strokeWidth="3" />
        <path d="M334 108 L352 126" stroke={OR_L} strokeWidth="6" strokeLinecap="round" />
        <path d="M308 90 q10-12 20 0" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/* ---------------------------------------------------------------- Suppliers hero: factory -> ship -> Karachi port */
const WAVE = "M-60 0 " + "q15 -7 30 0 t30 0 ".repeat(14);

export function SupplyLaneHero({ label, supplierLabel = "SUPPLIER · NINGBO", portLabel = "KARACHI PORT" }: {
  label?: string; supplierLabel?: string; portLabel?: string;
} = {}) {
  const id = clean(useId());
  const boxes: [number, number, string][] = [[206, 134, OR], [232, 134, BLUE], [258, 134, GRN], [284, 134, "#e9e3d3"], [232, 121, OR_L], [258, 121, "#8a6bff"], [284, 121, BLUE]];
  return (
    <svg viewBox="0 0 520 236" role="img" aria-label={label ?? "A supplier's factory, a container ship and the Karachi port, joined by a verified route"}>
      <defs>
        <linearGradient id={`sea${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#16264d" /><stop offset="1" stopColor="#08090a" /></linearGradient>
        <radialGradient id={`sun${id}`} cx="50%" cy="100%" r="70%"><stop offset="0" stopColor={OR} stopOpacity="0.28" /><stop offset="1" stopColor={OR} stopOpacity="0" /></radialGradient>
        <clipPath id={`clip${id}`}><rect x="0" y="0" width="520" height="236" rx="14" /></clipPath>
      </defs>
      <g clipPath={`url(#clip${id})`}>
        <rect width="520" height="236" fill="#0d1220" /><rect width="520" height="236" fill={`url(#sun${id})`} />
        {[[40, 22], [120, 40], [190, 14], [330, 24], [410, 10], [480, 36], [270, 50], [60, 66]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.4 : 0.9} fill="#fff" opacity="0.5" />)}
        <rect y="172" width="520" height="64" fill={`url(#sea${id})`} />
        <g className="art-drift" style={{ animationDuration: "9s" }}><path d={WAVE} transform="translate(0 182)" fill="none" stroke="#3d7bff" strokeOpacity="0.35" strokeWidth="1.4" /></g>
        <g className="art-drift" style={{ animationDuration: "6s" }}><path d={WAVE} transform="translate(-20 200)" fill="none" stroke="#8fb0e6" strokeOpacity="0.22" strokeWidth="1.2" /></g>

        {/* factory */}
        <g>
          <rect x="24" y="126" width="92" height="46" fill="#1c2030" stroke="rgba(255,255,255,0.1)" />
          <polygon points="24,126 24,108 44,126 44,108 64,126 64,108 84,126 84,108 104,126 116,126 116,126" fill="#252b45" stroke="rgba(255,255,255,0.1)" />
          <rect x="98" y="84" width="11" height="44" fill="#252b45" stroke="rgba(255,255,255,0.1)" /><rect x="96" y="80" width="15" height="6" fill={OR_D} />
          {[34, 56, 78].map((x) => <rect key={x} x={x} y="138" width="12" height="9" rx="1" fill={OR_L} opacity="0.85" />)}
          <rect x="98" y="150" width="14" height="22" fill="#0e0f11" />
          <g className="art-smoke"><circle cx="104" cy="70" r="5" fill="#fff" opacity="0.14" /><circle cx="110" cy="58" r="7" fill="#fff" opacity="0.1" /></g>
        </g>

        {/* ship */}
        <g className="art-bob">
          {boxes.map(([x, y, f]) => <rect key={`${x}${y}`} x={x} y={y} width="24" height="12" rx="1.5" fill={f} stroke="rgba(0,0,0,0.25)" strokeWidth="0.8" />)}
          <rect x="318" y="108" width="26" height="38" rx="2" fill="#e9e3d3" /><rect x="322" y="113" width="18" height="5" rx="1" fill="#16264d" /><rect x="322" y="122" width="18" height="3" rx="1" fill="#16264d" opacity="0.6" />
          <rect x="327" y="98" width="8" height="12" fill={OR_D} />
          <path d="M190 146 H352 L338 176 H208 Z" fill="#171a26" stroke="rgba(255,255,255,0.14)" /><path d="M196 158 H346" stroke={OR} strokeWidth="2.4" />
        </g>

        {/* Karachi port crane */}
        <g>
          <rect x="396" y="170" width="124" height="8" fill="#1c2030" />
          <path d="M430 170 L440 96 M476 170 L466 96" stroke="#8fb0e6" strokeOpacity="0.55" strokeWidth="3" />
          <path d="M432 140 H474" stroke="#8fb0e6" strokeOpacity="0.4" strokeWidth="2" />
          <rect x="376" y="90" width="132" height="8" rx="2" fill="#2b3556" stroke="rgba(255,255,255,0.12)" />
          <path d="M380 98 L400 90 M440 90 L376 90" stroke="#8fb0e6" strokeOpacity="0.45" strokeWidth="1.6" />
          <g className="art-hang"><path d="M398 98 V122" stroke="#8fb0e6" strokeWidth="1.4" /><rect x="386" y="122" width="24" height="12" rx="1.5" fill={OR} stroke="rgba(0,0,0,0.25)" strokeWidth="0.8" /></g>
          {[[470, 158, BLUE], [492, 158, GRN], [481, 146, "#e9e3d3"], [504, 158, OR_L]].map(([x, y, f]) => <rect key={`${x}${y}`} x={x as number} y={y as number} width="20" height="12" rx="1.5" fill={f as string} stroke="rgba(0,0,0,0.25)" strokeWidth="0.8" />)}
        </g>

        {/* verified route */}
        <path className="art-dash" d="M76 74 C 170 -6, 350 -6, 444 74" fill="none" stroke={OR_L} strokeWidth="2" strokeLinecap="round" strokeDasharray="2 9" />
        {[[76, 74], [444, 74]].map(([x, y]) => (<g key={x}><circle cx={x} cy={y} r="9" fill={OR} fillOpacity="0.18" /><circle cx={x} cy={y} r="4.5" fill={OR_L} /></g>))}
        <g className="art-float">
          <path d="M260 8 l22 7 v14 c0 14 -10 22 -22 27 c-12 -5 -22 -13 -22 -27 v-14 z" fill="#0e0f11" fillOpacity="0.92" stroke={GRN} strokeWidth="1.8" />
          <path d="M250 31 l7 7 l14-15" fill="none" stroke={GRN} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <text x="60" y="222" fill="#f3f0e8" fillOpacity="0.55" fontSize="9" fontFamily="var(--mono)" letterSpacing="1.6">{supplierLabel}</text>
        <text x="400" y="222" fill="#f3f0e8" fillOpacity="0.55" fontSize="9" fontFamily="var(--mono)" letterSpacing="1.6">{portLabel}</text>
      </g>
    </svg>
  );
}

/* ---------------------------------------------------------------- generated supplier artwork (seeded by name) */
function palette(name: string) { return PALETTES[hash(name) % PALETTES.length]; }

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

/** Square avatar: a unique pattern per supplier name, its initials and an allowlist badge. */
export function SupplierAvatar({ name, allowlisted = true, size = 52 }: { name: string; allowlisted?: boolean; size?: number }) {
  const id = clean(useId());
  const h = hash(name), [dark, mid, acc] = palette(name), r = rng(h);
  const kind = h % 4;
  let art: ReactNode;
  if (kind === 0) art = [0, 1, 2, 3].map((i) => <circle key={i} cx={r() > 0.5 ? 0 : 56} cy={r() > 0.5 ? 0 : 56} r={14 + i * 11} fill="none" stroke={acc} strokeOpacity={0.35 - i * 0.06} strokeWidth="3" />);
  else if (kind === 1) art = Array.from({ length: 9 }, (_, i) => <line key={i} x1={i * 9 - 20} y1="60" x2={i * 9 + 28} y2="-4" stroke={acc} strokeOpacity={0.18 + (i % 3) * 0.08} strokeWidth="3" />);
  else if (kind === 2) art = Array.from({ length: 36 }, (_, i) => <circle key={i} cx={6 + (i % 6) * 9.2} cy={6 + Math.floor(i / 6) * 9.2} r={1 + r() * 2.1} fill={acc} fillOpacity={0.2 + r() * 0.3} />);
  else art = Array.from({ length: 5 }, (_, i) => <polygon key={i} points={`${r() * 56},${r() * 56} ${r() * 56},${r() * 56} ${r() * 56},${r() * 56}`} fill={i % 2 ? acc : mid} fillOpacity={0.22} />);
  return (
    <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
      <defs>
        <linearGradient id={`a${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={mid} /><stop offset="1" stopColor={dark} /></linearGradient>
        <clipPath id={`k${id}`}><rect width="56" height="56" rx="15" /></clipPath>
      </defs>
      <g clipPath={`url(#k${id})`}><rect width="56" height="56" fill={`url(#a${id})`} />{art}<rect width="56" height="56" fill="none" stroke="rgba(255,255,255,0.16)" /></g>
      <text x="28" y="35.5" textAnchor="middle" fill="#fff" fontSize="21" fontFamily="var(--serif)" fontWeight="500">{initials(name)}</text>
      <g transform="translate(46 46)">
        <circle r="9" fill="#0e0f11" /><circle r="6.6" fill={allowlisted ? GRN : RED} />
        {allowlisted ? <path d="M-3 0.2 l2.2 2.2 l4-4.4" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          : <path d="M-2.6 -2.6 l5.2 5.2 M2.6 -2.6 l-5.2 5.2" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />}
      </g>
    </svg>
  );
}

/** Wide cover image for a supplier card, generated from the name. */
export function SupplierBanner({ name }: { name: string }) {
  const id = clean(useId());
  const h = hash(name), [dark, mid, acc] = palette(name), r = rng(h ^ 0x9e3779b9);
  const dots = Array.from({ length: 9 }, (_, i) => ({ x: r() * 320, y: r() * 76, rad: 6 + r() * 26, o: 0.07 + r() * 0.16, c: i % 3 === 0 ? acc : "#fff" }));
  const y0 = 18 + r() * 40, y1 = 8 + r() * 56, y2 = 14 + r() * 50;
  return (
    <svg viewBox="0 0 320 76" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true" style={{ display: "block" }}>
      <defs>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={dark} /><stop offset="1" stopColor={mid} /></linearGradient>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stopColor="#14161a" stopOpacity="0" /><stop offset="1" stopColor="#14161a" stopOpacity="0.95" /></linearGradient>
      </defs>
      <rect width="320" height="76" fill={`url(#b${id})`} />
      {dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.rad} fill={d.c} fillOpacity={d.o} />)}
      <path d={`M-10 ${y0} C 70 ${y1}, 190 ${y2 + 30}, 330 ${y1 + 8}`} fill="none" stroke={acc} strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="2 7" strokeLinecap="round" />
      <path d={`M-10 ${y2 + 10} C 90 ${y0 + 20}, 220 ${y1}, 330 ${y2}`} fill="none" stroke="#fff" strokeOpacity="0.16" strokeWidth="1.2" />
      <rect width="320" height="76" fill={`url(#f${id})`} />
    </svg>
  );
}

/* ---------------------------------------------------------------- small glyphs + empty states */
export const MailGlyph = () => (<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3.5 7l8.5 6 8.5-6" /></svg>);
export const ChatGlyph = () => (<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1.4-4.2A8 8 0 1 1 8.4 18.7z" /><path d="M9 9.5c.3 2.2 2.3 4.2 4.5 4.5l1.3-1.3-2-1-.8.6a3.5 3.5 0 0 1-1.5-1.5l.6-.8-1-2z" /></svg>);

export function EmptyDocsArt() {
  const dash = { fill: "none", stroke: "rgba(243,240,232,0.28)", strokeWidth: 1.4, strokeDasharray: "4 4", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox="0 0 220 130" width="220" height="130" aria-hidden="true">
      <g transform="translate(24 22) rotate(-10)"><rect width="56" height="74" rx="5" {...dash} /></g>
      <g transform="translate(138 20) rotate(9)"><rect width="56" height="74" rx="5" {...dash} /></g>
      <g transform="translate(78 12)"><rect width="64" height="84" rx="5" fill="rgba(255,255,255,0.04)" stroke="rgba(243,240,232,0.4)" strokeWidth="1.4" /><rect x="10" y="12" width="26" height="4" rx="2" fill="rgba(243,240,232,0.3)" /><rect x="10" y="22" width="44" height="3" rx="1.5" fill="rgba(243,240,232,0.16)" /><rect x="10" y="29" width="38" height="3" rx="1.5" fill="rgba(243,240,232,0.16)" /></g>
      <g className="art-float"><circle cx="110" cy="100" r="17" fill={OR} /><path d="M110 92 v16 M102 100 h16" stroke="#0e0f11" strokeWidth="3" strokeLinecap="round" /></g>
    </svg>
  );
}

export function EmptySuppliersArt() {
  return (
    <svg viewBox="0 0 220 130" width="220" height="130" aria-hidden="true">
      <path d="M110 12 l36 12 v26 c0 24 -16 40 -36 48 c-20 -8 -36 -24 -36 -48 v-26 z" fill="rgba(255,255,255,0.04)" stroke="rgba(243,240,232,0.4)" strokeWidth="1.4" strokeDasharray="5 4" />
      <path d="M96 52 l10 10 l20-22" fill="none" stroke={GRN} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" opacity="0.8" />
      <g opacity="0.5" fill="none" stroke="rgba(243,240,232,0.45)" strokeWidth="1.3"><rect x="12" y="78" width="40" height="30" /><path d="M12 78 l10 -10 l10 10 l10 -10 l10 10" /></g>
      <g opacity="0.5" fill="none" stroke="rgba(243,240,232,0.45)" strokeWidth="1.3"><path d="M178 108 V70 M198 108 V70 M170 70 H206 M178 70 l-8 10" /></g>
      <g className="art-float"><circle cx="110" cy="104" r="17" fill={OR} /><path d="M110 96 v16 M102 104 h16" stroke="#0e0f11" strokeWidth="3" strokeLinecap="round" /></g>
    </svg>
  );
}
