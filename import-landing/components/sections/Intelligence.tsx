"use client";

import { useEffect, useRef, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Doc from "../Doc";
import { INTEL_ROWS, type DocKind, type FieldKey } from "@/lib/docs";
import { useSectionAnim } from "@/lib/useSectionAnim";

/**
 * SECTION 05: Document intelligence (charcoal).
 * Connecting lines are measured from the real rows (so they always line up) and drawn in by CSS
 * (.link-path in globals.css) once the grid scrolls into view.
 */

type LinkDef = { from: DocKind; to: DocKind; f: FieldKey; tone: "bad" | "ok" };
const LINKS: LinkDef[] = [
  { from: "inv", to: "pl", f: "qty", tone: "bad" },
  { from: "pl", to: "bl", f: "weight", tone: "ok" },
  { from: "pl", to: "bl", f: "container", tone: "ok" },
];

type Measured = LinkDef & { x1: number; y1: number; x2: number; y2: number };

export default function Intelligence() {
  const ref = useRef<HTMLElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [links, setLinks] = useState<Measured[]>([]);

  useSectionAnim(ref, (q) => {
    const el = q(".intel-grid")[0] as HTMLElement;
    ScrollTrigger.create({
      trigger: el,
      start: "top 70%",
      once: true,
      onEnter: () => el.classList.add("links-in"),
    });
  });

  useEffect(() => {
    const g = grid.current;
    if (!g) return;
    const calc = () => {
      if (!window.matchMedia("(min-width: 768px)").matches) {
        setLinks([]);
        return;
      }
      const gr = g.getBoundingClientRect();
      const out: Measured[] = [];
      for (const l of LINKS) {
        const a = g.querySelector<HTMLElement>(`[data-doc="${l.from}"]`);
        const b = g.querySelector<HTMLElement>(`[data-doc="${l.to}"]`);
        const ra = g.querySelector<HTMLElement>(`[data-doc="${l.from}"] [data-f="${l.f}"]`);
        const rb = g.querySelector<HTMLElement>(`[data-doc="${l.to}"] [data-f="${l.f}"]`);
        if (!a || !b || !ra || !rb) continue;
        const A = a.getBoundingClientRect();
        const B = b.getBoundingClientRect();
        const RA = ra.getBoundingClientRect();
        const RB = rb.getBoundingClientRect();
        out.push({
          ...l,
          x1: A.right - gr.left,
          y1: RA.top + RA.height / 2 - gr.top,
          x2: B.left - gr.left,
          y2: RB.top + RB.height / 2 - gr.top,
        });
      }
      setLinks(out);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(g);
    window.addEventListener("load", calc);
    document.fonts?.ready.then(calc);
    return () => {
      ro.disconnect();
      window.removeEventListener("load", calc);
    };
  }, []);

  return (
    <section ref={ref} id="verification" aria-labelledby="intel-title" className="section py-28 md:py-40">
      <div aria-hidden="true" className="glow glow-blue left-[20%] top-[25%] h-[600px] w-[900px]" />
      <div className="mx-auto max-w-content px-6">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <p className="eyebrow text-copper-light" data-r>
              Document intelligence
            </p>
            <h2 id="intel-title" className="h2 mt-6 max-w-[22ch]" data-r>
              Not just extraction. <em>True</em> cross-document verification.
            </h2>
          </div>
          <p className="lede lg:col-span-4" data-r data-d="0.1">
            Reading a document is easy. Knowing that two of them disagree, and why it matters, is the hard part.
          </p>
        </div>

        <div
          ref={grid}
          className="intel-grid glass relative mt-16 grid gap-8 rounded-[28px] p-6 text-[13px] md:grid-cols-3 md:gap-x-10 md:p-10 md:text-[10.5px] lg:gap-x-16 lg:text-[13px]"
          data-r
        >
          <div aria-hidden="true" className="dot-grid pointer-events-none absolute inset-0 rounded-[28px]" />
          <Doc kind="inv" rows={INTEL_ROWS.inv} mark={{ field: "qty", note: "Invoice 1,200" }} className="relative z-10" />
          <Doc kind="pl" rows={INTEL_ROWS.pl} mark={{ field: "qty", note: "Packing list 1,000" }} className="relative z-10" />
          <Doc kind="bl" rows={INTEL_ROWS.bl} className="relative z-10" />

          <svg className="pointer-events-none absolute inset-0 z-0 hidden h-full w-full overflow-visible md:block" aria-hidden="true">
            {links.map((l) => {
              const mx = (l.x1 + l.x2) / 2;
              const bad = l.tone === "bad";
              return (
                <g key={`${l.from}-${l.to}-${l.f}`}>
                  <path
                    className="link-path"
                    pathLength={1}
                    d={`M ${l.x1} ${l.y1} C ${mx} ${l.y1} ${mx} ${l.y2} ${l.x2} ${l.y2}`}
                    fill="none"
                    stroke={bad ? "#FF9F62" : "rgba(243,240,232,0.55)"}
                    strokeWidth={bad ? 2 : 1.5}
                  />
                  <circle cx={l.x1} cy={l.y1} r="3" fill={bad ? "#FF9F62" : "rgba(243,240,232,0.7)"} />
                  <circle cx={l.x2} cy={l.y2} r="3" fill={bad ? "#FF9F62" : "rgba(243,240,232,0.7)"} />
                  {bad && <circle className="pulse-dot" cx={mx} cy={(l.y1 + l.y2) / 2} r="6" fill="#C0392B" />}
                </g>
              );
            })}
          </svg>
        </div>

        {/* finding card: both values, the source of each, the rule and a suggested fix */}
        <div className="glass mt-6 grid gap-px overflow-hidden rounded-[24px] md:grid-cols-[1.2fr_1fr_1fr_1.5fr]" data-r>
          <div className="bg-[linear-gradient(135deg,rgba(192,57,43,0.12),transparent_60%)] p-6 md:p-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-signal/40 bg-signal/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-ivory">
              <span className="pulse-dot h-2 w-2 rounded-full bg-signal" aria-hidden="true" />
              Blocker
            </span>
            <h3 className="mt-4 font-serif text-[24px] leading-tight text-ivory">Quantity mismatch</h3>
            <p className="mt-3 text-[14px] leading-relaxed text-ivory/60">
              Rule: declared quantities must agree across the invoice and the packing list.
            </p>
          </div>
          <div className="border-white/5 p-6 md:border-l md:p-7">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ivory/50">Commercial Invoice</p>
            <p className="mt-3 font-mono text-[30px] text-ivory">1,200</p>
            <p className="font-mono text-[12px] text-ivory/50">units</p>
          </div>
          <div className="border-white/5 p-6 md:border-l md:p-7">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ivory/50">Packing List</p>
            <p className="mt-3 font-mono text-[30px] text-copper-light">1,000</p>
            <p className="font-mono text-[12px] text-ivory/50">units</p>
          </div>
          <div className="border-white/5 p-6 md:border-l md:p-7">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-copper-light">Suggested fix</p>
            <p className="mt-3 text-[15px] leading-relaxed text-ivory/80">
              Request a corrected packing list from the supplier, or a corrected invoice if that is the document in
              error. Upload the revised file and it is rechecked automatically.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
