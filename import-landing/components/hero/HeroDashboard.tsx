import type { ReactNode } from "react";
import { BRAND_NAME } from "@/lib/config";

/**
 * Product dashboard shown at the end of the hero (class .h-dash is animated by lib/heroTimeline.ts).
 * Purely illustrative, all figures are sample data. Charts are inline SVG, no chart library.
 */

const WEEKS = [32, 41, 38, 52, 47, 61, 58, 72];
const chart = (() => {
  const w = 520, h = 120, max = 80;
  const pts = WEEKS.map((v, i) => [(i / (WEEKS.length - 1)) * w, h - (v / max) * h] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return { w, h, line, area: `${line} L${w} ${h} L0 ${h} Z`, last: pts[pts.length - 1] };
})();

const spark = (vals: number[]) =>
  vals.map((v, i) => `${i ? "L" : "M"}${(i / (vals.length - 1)) * 64} ${22 - (v / Math.max(...vals)) * 20}`).join(" ");

const VERDICTS = [
  { label: "Clear", pct: 68, color: "#6FA582" },
  { label: "Fix first", pct: 24, color: "#F07A2E" },
  { label: "Hold risk", pct: 8, color: "#C0392B" },
];

const FEED = [
  { t: "09:42", e: "Quantity mismatch flagged", tone: "bg-signal" },
  { t: "09:41", e: "Permit check: certificate not found", tone: "bg-copper" },
  { t: "09:41", e: "Bill of lading read", tone: "bg-signal-ok" },
  { t: "09:40", e: "Packing list read", tone: "bg-signal-ok" },
  { t: "09:40", e: "Commercial invoice read", tone: "bg-signal-ok" },
];

const NAV = ["Overview", "Shipments", "Documents", "Suppliers", "Rules library"];

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-white/[0.07] bg-white/[0.03] ${className}`}>{children}</div>;
}

function Label({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ivory/45">{children}</p>;
}

export default function HeroDashboard() {
  return (
    <div className="h-dash pointer-events-none absolute left-1/2 top-[55%] z-[7] w-[min(1120px,94vw)]" aria-hidden="true">
      {/* light behind the screen */}
      <div className="absolute -inset-10 -z-10 rounded-[48px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(240,122,46,0.25),transparent_70%),radial-gradient(50%_60%_at_0%_100%,rgba(61,123,255,0.18),transparent_70%)] blur-2xl" />

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[linear-gradient(180deg,rgba(26,28,32,0.96),rgba(14,15,17,0.98))] text-[12px] text-ivory shadow-[0_80px_160px_-40px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.08)]">
        {/* window chrome */}
        <div className="flex items-center gap-4 border-b border-white/[0.07] px-4 py-2.5">
          <span className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          </span>
          <span className="mx-auto truncate rounded-md border border-white/[0.07] bg-white/[0.03] px-4 py-1 font-mono text-[10.5px] text-ivory/50">
            app.{BRAND_NAME.toLowerCase()}.pk/shipments/TXQU8045123
          </span>
          <span className="hidden rounded-full border border-white/10 px-2.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ivory/45 sm:block">
            Sample data
          </span>
        </div>

        <div className="grid lg:grid-cols-[176px_1fr]">
          {/* sidebar */}
          <aside className="hidden flex-col border-r border-white/[0.07] p-3 lg:flex">
            <p className="flex items-center gap-2 px-2 py-2">
              <span className="relative block h-[14px] w-[14px]">
                <span className="absolute inset-0 border border-ivory/70" />
                <span className="absolute left-[4px] top-[4px] h-[6px] w-[6px] bg-copper" />
              </span>
              <span className="font-serif text-[14px]">{BRAND_NAME}</span>
            </p>
            <ul className="mt-3 space-y-0.5">
              {NAV.map((n, i) => (
                <li
                  key={n}
                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 ${
                    i === 1 ? "bg-copper/10 text-ivory shadow-[inset_0_0_0_1px_rgba(240,122,46,0.25)]" : "text-ivory/55"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${i === 1 ? "bg-copper" : "bg-white/20"}`} />
                  {n}
                </li>
              ))}
            </ul>
            <div className="mt-auto rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
              <p className="text-[11px] text-ivory/80">Karachi Home Imports</p>
              <p className="font-mono text-[9.5px] text-ivory/40">Importer workspace</p>
            </div>
          </aside>

          <div className="min-w-0 space-y-3 p-4">
            {/* shipment header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <Label>Shipment review</Label>
                <p className="mt-1 truncate font-serif text-[18px] leading-tight">TXQU 804512 3 &middot; LED desk lamps</p>
                <p className="mt-0.5 text-[11px] text-ivory/45">Shenzhen &rarr; Karachi &middot; 50 cartons &middot; FOB</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="hidden rounded-full border border-white/10 px-3 py-1.5 text-[11px] text-ivory/70 sm:block">
                  Draft supplier message
                </span>
                <span className="inline-flex items-center gap-2 rounded-full bg-[linear-gradient(180deg,#ff9a52,#e2691f)] px-3.5 py-1.5 text-[12px] font-semibold text-charcoal shadow-[0_8px_24px_-8px_rgba(240,122,46,0.9)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-charcoal" /> Fix first
                </span>
              </div>
            </div>

            {/* KPI row */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                { k: "Documents read", v: "3/3", s: [1, 2, 2, 3, 3, 3], c: "#6FA582" },
                { k: "Fields cross-checked", v: "42", s: [8, 14, 19, 26, 33, 42], c: "#7EA6FF" },
                { k: "Blockers", v: "1", s: [0, 0, 1, 1, 1, 1], c: "#C0392B" },
                { k: "Warnings", v: "1", s: [0, 1, 1, 1, 1, 1], c: "#F07A2E" },
              ].map((m) => (
                <Card key={m.k} className="p-3">
                  <Label>{m.k}</Label>
                  <div className="mt-2 flex items-end justify-between">
                    <span className="font-mono text-[22px] leading-none">{m.v}</span>
                    <svg width="64" height="24" viewBox="0 0 64 24" className="overflow-visible">
                      <path d={spark(m.s)} fill="none" stroke={m.c} strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </div>
                </Card>
              ))}
            </div>

            <div className="grid gap-3 md:grid-cols-[1.65fr_1fr]">
              <div className="space-y-3">
                {/* activity chart */}
                <Card className="hidden p-3 md:block">
                  <div className="flex items-center justify-between">
                    <Label>Documents verified &middot; last 8 weeks</Label>
                    <span className="font-mono text-[10.5px] text-signal-ok">+24%</span>
                  </div>
                  <svg viewBox={`0 0 ${chart.w} ${chart.h + 6}`} className="mt-2 h-[110px] w-full" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="dash-area" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#F07A2E" stopOpacity="0.35" />
                        <stop offset="100%" stopColor="#3D7BFF" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {[0.25, 0.5, 0.75].map((g) => (
                      <line key={g} x1="0" x2={chart.w} y1={chart.h * g} y2={chart.h * g} stroke="rgba(255,255,255,0.06)" />
                    ))}
                    <path d={chart.area} fill="url(#dash-area)" />
                    <path d={chart.line} fill="none" stroke="#FF9F62" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                    <circle cx={chart.last[0]} cy={chart.last[1]} r="4" fill="#FF9F62" />
                  </svg>
                </Card>

                {/* findings */}
                <Card className="p-3">
                  <Label>Findings</Label>
                  <ul className="mt-2 divide-y divide-white/[0.06]">
                    <li className="flex items-center gap-3 py-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-signal" />
                      <span className="min-w-0 flex-1 truncate">Quantity differs: invoice 1,200 / packing list 1,000</span>
                      <span className="rounded border border-signal/50 px-1.5 font-mono text-[9.5px] uppercase text-signal">Blocker</span>
                    </li>
                    <li className="flex items-center gap-3 py-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-copper" />
                      <span className="min-w-0 flex-1 truncate">No certificate found for this product category</span>
                      <span className="rounded border border-copper/50 px-1.5 font-mono text-[9.5px] uppercase text-copper-light">Warning</span>
                    </li>
                    <li className="flex items-center gap-3 py-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-signal-ok" />
                      <span className="min-w-0 flex-1 truncate text-ivory/70">Consignee and container number match</span>
                      <span className="rounded border border-signal-ok/40 px-1.5 font-mono text-[9.5px] uppercase text-signal-ok">Clear</span>
                    </li>
                  </ul>
                </Card>
              </div>

              <div className="hidden space-y-3 md:block">
                {/* verdict donut */}
                <Card className="p-3">
                  <Label>Shipments by verdict</Label>
                  <div className="mt-2 flex items-center gap-4">
                    <svg width="86" height="86" viewBox="0 0 100 100" className="-rotate-90">
                      <circle cx="50" cy="50" r="36" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" />
                      {VERDICTS.reduce<{ off: number; els: ReactNode[] }>(
                        (acc, v) => {
                          const len = (v.pct / 100) * 226.2;
                          acc.els.push(
                            <circle
                              key={v.label}
                              cx="50"
                              cy="50"
                              r="36"
                              fill="none"
                              stroke={v.color}
                              strokeWidth="12"
                              strokeDasharray={`${len - 2} ${226.2 - len + 2}`}
                              strokeDashoffset={-acc.off}
                            />,
                          );
                          acc.off += len;
                          return acc;
                        },
                        { off: 0, els: [] },
                      ).els}
                    </svg>
                    <ul className="space-y-1.5 text-[11px]">
                      {VERDICTS.map((v) => (
                        <li key={v.label} className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full" style={{ background: v.color }} />
                          <span className="text-ivory/70">{v.label}</span>
                          <span className="ml-auto pl-3 font-mono text-ivory">{v.pct}%</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </Card>

                {/* activity feed */}
                <Card className="p-3">
                  <Label>Activity</Label>
                  <ol className="relative mt-2 space-y-2.5 pl-4 before:absolute before:bottom-1 before:left-[3px] before:top-1 before:w-px before:bg-white/10">
                    {FEED.map((f, i) => (
                      <li key={i} className="relative">
                        <span className={`absolute -left-4 top-[5px] h-[7px] w-[7px] rounded-full ${f.tone}`} />
                        <p className="truncate text-[11px] text-ivory/80">{f.e}</p>
                        <p className="font-mono text-[9.5px] text-ivory/35">Today {f.t}</p>
                      </li>
                    ))}
                  </ol>
                </Card>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
