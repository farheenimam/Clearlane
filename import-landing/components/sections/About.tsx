"use client";

import { useRef, type ReactNode } from "react";
import Doc from "../Doc";
import Floating, { FloatingElement } from "../Floating";
import { useSectionAnim } from "@/lib/useSectionAnim";

/** SECTION 02: About the platform. Reveal tuning: lib/useSectionAnim.ts */

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d={d} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const PILLARS: { t: string; d: string; icon: ReactNode }[] = [
  {
    t: "Cross-checked",
    d: "Invoice, packing list and bill of lading compared field by field.",
    icon: <Icon d="M4 7h10M4 12h16M4 17h10M17 5l3 2-3 2M17 15l3 2-3 2" />,
  },
  {
    t: "Before filing",
    d: "Problems surface while the supplier can still correct them.",
    icon: <Icon d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />,
  },
  {
    t: "Rule-backed",
    d: "Every flag cites the PSQCA, PTA, DRAP or Food Authority rule.",
    icon: <Icon d="M9 12l2 2 4-4M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" />,
  },
];

export default function About() {
  const ref = useRef<HTMLElement>(null);
  useSectionAnim(ref);

  return (
    <section ref={ref} id="about" aria-labelledby="about-title" className="section py-28 md:py-40">
      <div aria-hidden="true" className="glow glow-blue left-[-10%] top-[10%] h-[520px] w-[620px]" />
      <div aria-hidden="true" className="glow glow-orange bottom-[-10%] right-[-5%] h-[520px] w-[620px]" />

      <div className="mx-auto grid max-w-content gap-16 px-6 lg:grid-cols-12 lg:items-center lg:gap-12">
        <div className="lg:col-span-6">
          <p className="eyebrow text-copper-light" data-r>
            About the platform
          </p>
          <h2 id="about-title" className="h2 mt-6 max-w-[16ch]" data-r>
            Import paperwork, <em>verified</em> before it costs you.
          </h2>
          <div className="lede mt-8 max-w-[34rem] space-y-5">
            <p data-r>
              Your foreign supplier prepares the commercial invoice, the packing list and the bill of lading, often
              separately. When they disagree, or a required permit is missing, customs holds the shipment and you pay
              for every day at the port.
            </p>
            <p data-r data-d="0.1">
              Existing tools track your declaration after it is filed. We check the supplier&rsquo;s documents
              against each other and against Pakistan&rsquo;s rules before it is, while there is still time to fix them.
            </p>
          </div>

          <ul className="mt-12 grid gap-3 sm:grid-cols-3">
            {PILLARS.map((p, i) => (
              <li key={p.t} className="glass glass-hover rounded-2xl p-5" data-r data-d={String(0.1 + i * 0.08)}>
                <span className="grid h-9 w-9 place-items-center rounded-xl border border-copper/30 bg-copper/10 text-copper-light">
                  {p.icon}
                </span>
                <h3 className="mt-4 text-[15px] font-semibold text-ivory">{p.t}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ivory/60">{p.d}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-6" data-r data-d="0.1">
          <Floating className="glass relative mx-auto h-[480px] w-full max-w-[560px] overflow-hidden rounded-[28px] p-6 sm:h-[540px]">
            <div aria-hidden="true" className="dot-grid absolute inset-0" />
            <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_25%,rgba(240,122,46,0.22),transparent_55%),radial-gradient(ellipse_at_15%_85%,rgba(61,123,255,0.16),transparent_55%)]" />
            <FloatingElement depth={0.6} bob={0} className="absolute left-6 top-8 w-[56%]">
              <Doc kind="inv" compact mark={{ field: "qty", note: "1,200 units" }} className="-rotate-[5deg] text-[12px]" />
            </FloatingElement>
            <FloatingElement depth={1.4} bob={2.3} className="absolute right-6 top-[160px] w-[56%]">
              <Doc kind="pl" compact mark={{ field: "qty", note: "1,000 units" }} className="rotate-[3deg] text-[12px]" />
            </FloatingElement>
            <FloatingElement depth={0.9} bob={4.6} className="absolute bottom-10 left-[10%] w-[56%]">
              <Doc kind="bl" compact className="-rotate-[1.5deg] text-[12px]" />
            </FloatingElement>
            <FloatingElement depth={2.4} bob={1.2} className="absolute right-6 top-7 z-10">
              <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
                <span className="pulse-dot h-2.5 w-2.5 rounded-full bg-signal" aria-hidden="true" />
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ivory/55">Quantity mismatch</p>
                  <p className="font-mono text-[14px] text-ivory">
                    1,200 <span className="text-copper-light">&ne;</span> 1,000 units
                  </p>
                </div>
              </div>
            </FloatingElement>
            <p className="absolute bottom-4 right-6 font-mono text-[10px] uppercase tracking-[0.18em] text-ivory/45">
              Sample documents, fictional data
            </p>
          </Floating>
        </div>
      </div>
    </section>
  );
}
