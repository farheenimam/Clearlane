"use client";

import { useRef } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useSectionAnim } from "@/lib/useSectionAnim";

/**
 * SECTION 06: Pakistan compliance intelligence (ivory).
 * Diagram animates left to right through CSS transitions when `.flow-in` is added on scroll.
 * Tune: STAGGER (seconds between nodes). Transition durations are in globals.css (.flow-node, .flow-link).
 */
const STAGGER = 0.55;

const AUTHORITIES = ["PSQCA", "PTA", "DRAP", "Food Authority"];

const NODES = [
  { k: "Product", v: "Mobile phone" },
  { k: "HS Code", v: "8517.13" },
  { k: "Relevant Authority", v: "PTA" },
  { k: "Required Documentation", v: "Device approval certificate" },
];

export default function Compliance() {
  const ref = useRef<HTMLElement>(null);
  useSectionAnim(ref, (q) => {
    const flow = q(".flow")[0] as HTMLElement;
    ScrollTrigger.create({ trigger: flow, start: "top 72%", once: true, onEnter: () => flow.classList.add("flow-in") });
  });

  return (
    <section ref={ref} id="compliance" aria-labelledby="compliance-title" className="section py-28 md:py-40">
      <div aria-hidden="true" className="glow glow-orange right-[-10%] top-[20%] h-[560px] w-[700px]" />
      <div aria-hidden="true" className="glow glow-blue bottom-[-10%] left-[-5%] h-[460px] w-[600px]" />
      <div className="mx-auto max-w-content px-6">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="eyebrow text-copper-light" data-r>
              Pakistan compliance intelligence
            </p>
            <h2 id="compliance-title" className="h2 mt-6" data-r>
              Compliance checks built for <em>Pakistan&rsquo;s</em> import rules.
            </h2>
          </div>
          <p className="lede lg:col-span-5" data-r data-d="0.1">
            A maintained rules table maps each product to its authority, and every flag cites the rule behind it, so
            importers and clearing agents always know why something was raised.
          </p>
        </div>

        <ul className="mt-12 flex flex-wrap gap-3" aria-label="Authorities covered" data-r>
          {AUTHORITIES.map((a) => (
            <li
              key={a}
              className="glass cursor-default rounded-full px-5 py-2 font-mono text-[13px] tracking-wide text-ivory/85 transition-all duration-300 hover:-translate-y-0.5 hover:border-copper/50 hover:text-ivory hover:shadow-[0_12px_30px_-14px_rgba(240,122,46,0.8)]"
            >
              {a}
            </li>
          ))}
        </ul>

        <div className="glass mt-14 rounded-[28px] p-5 md:p-8" data-r>
          <ol className="flow flex flex-col items-stretch md:flex-row md:items-center" aria-label="How a product is mapped to documentation">
            {NODES.map((n, i) => (
              <li key={n.k} className="contents">
                <div
                  className={`flow-node flex-1 rounded-2xl border p-6 ${
                    i === NODES.length - 1
                      ? "border-copper/40 bg-[linear-gradient(160deg,rgba(240,122,46,0.16),rgba(240,122,46,0.03))] shadow-[0_20px_60px_-30px_rgba(240,122,46,0.6)]"
                      : "border-white/[0.07] bg-white/[0.025]"
                  }`}
                  style={{ transitionDelay: `${i * STAGGER}s` }}
                >
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-copper-light">
                    0{i + 1} {n.k}
                  </p>
                  <p className="mt-3 font-serif text-[23px] leading-tight text-ivory">{n.v}</p>
                </div>
                {i < NODES.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="flow-link mx-auto block h-8 w-px bg-gradient-to-b from-copper/30 via-copper to-copper/30 md:mx-0 md:h-px md:w-auto md:flex-none md:basis-10 md:bg-gradient-to-r"
                    style={{ transitionDelay: `${i * STAGGER + 0.3}s` }}
                  />
                )}
              </li>
            ))}
          </ol>
          <p className="mt-5 font-mono text-[12px] text-ivory/45">Illustrative example only. Always confirm with the authority.</p>
        </div>

        <p className="mt-14 border-t border-white/10 pt-6 text-[14px] text-ivory/50" data-r>
          Independent tool. Not affiliated with or integrated into any government system.
        </p>
      </div>
    </section>
  );
}
