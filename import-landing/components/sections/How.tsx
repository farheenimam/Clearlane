"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useSectionAnim } from "@/lib/useSectionAnim";

/**
 * SECTION 04: How our platform works.
 * Scroll lighting: each step gets --lit (0..1) from its distance to the viewport centre, so the step being
 * read glows and the others stay dimly visible. Styles: .how-card / .how-dot in globals.css.
 * Tune: LIGHT_RANGE (fraction of viewport height over which a step fades from lit to dim).
 */
const LIGHT_RANGE = 0.36;

const STEPS = [
  {
    n: "01",
    t: "Send it on WhatsApp",
    d: "Forward your supplier's documents as photos, PDFs or a voice note. No app to install, no forms to fill.",
    chips: ["Photos", "PDFs", "Voice notes"],
  },
  {
    n: "02",
    t: "Identify and extract",
    d: "Each document's type and language is recognised, English or Chinese, and every field that has to agree is pulled out with a confidence score.",
    chips: ["Parties", "Goods", "HS code", "Quantities", "Weights", "Value", "Incoterms", "Container & seal"],
  },
  {
    n: "03",
    t: "Cross-check in three tiers",
    d: "Blockers like quantity, weight or consignee vs NTN. Warnings like vague descriptions or missing HS codes. Then Pakistan-specific permit checks.",
    chips: ["Blockers", "Warnings", "Pakistan permits"],
  },
  {
    n: "04",
    t: "Cite the Pakistan rule",
    d: "Each product is mapped from HS code to agency to required permit, and every flag shows both conflicting values and the rule behind it.",
    chips: ["PSQCA", "PTA", "DRAP", "Food Authority"],
  },
  {
    n: "05",
    t: "Urdu verdict, supplier fix",
    d: "You get Clear, Fix first or Hold risk in Urdu. Approve, and the fix request goes to your supplier in English or Chinese, then the revision is rechecked.",
    chips: ["Urdu verdict", "You approve first", "English or 中文", "Auto recheck"],
  },
  {
    n: "06",
    t: "Hand off a GD checklist",
    d: "Your clearing agent receives a pre-filled Goods Declaration checklist, built from documents that now agree.",
    chips: ["Pre-filled for the clearing agent", "Override any verdict"],
  },
];

export default function How() {
  const ref = useRef<HTMLElement>(null);
  useSectionAnim(ref, (q) => {
    const list = q(".how-list")[0] as HTMLElement;
    const steps = q(".how-step") as HTMLElement[];
    gsap.fromTo(
      q(".how-fill"),
      { scaleY: 0 },
      { scaleY: 1, ease: "none", scrollTrigger: { trigger: list, start: "top 55%", end: "bottom 55%", scrub: true } },
    );
    const light = () => {
      const vh = window.innerHeight;
      for (const s of steps) {
        const r = s.getBoundingClientRect();
        const t = Math.max(0, 1 - Math.abs(r.top + r.height / 2 - vh * 0.5) / (vh * LIGHT_RANGE));
        s.style.setProperty("--lit", (t * t * (3 - 2 * t)).toFixed(3));
      }
    };
    ScrollTrigger.create({ trigger: list, start: "top bottom", end: "bottom top", onUpdate: light, onRefresh: light });
    light();
  });

  return (
    <section ref={ref} id="how-it-works" aria-labelledby="how-title" className="section py-28 md:py-40">
      <div aria-hidden="true" className="glow glow-orange left-[30%] top-[30%] h-[700px] w-[700px]" />
      <div aria-hidden="true" className="glow glow-blue left-[-10%] top-[5%] h-[500px] w-[520px]" />

      <div className="mx-auto grid max-w-content gap-14 px-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-32">
            <p className="eyebrow text-copper-light" data-r>
              How our platform works
            </p>
            <h2 id="how-title" className="h2 mt-6" data-r>
              From supplier paperwork to <em>filing-ready</em>.
            </h2>
            <p className="lede mt-6" data-r data-d="0.1">
              Six steps, one flow. You stay in control of every decision, and nothing goes to your supplier without
              your approval.
            </p>
          </div>
        </div>

        <ol className="how-list relative list-none lg:col-span-8">
          <span aria-hidden="true" className="absolute bottom-8 left-[19px] top-8 w-px bg-white/10" />
          <span
            aria-hidden="true"
            className="how-fill absolute bottom-8 left-[18px] top-8 w-[3px] origin-top rounded-full bg-gradient-to-b from-copper-light via-copper to-copper-deep shadow-[0_0_16px_rgba(240,122,46,0.6)]"
          />
          {STEPS.map((s) => (
            <li key={s.n} className="how-step relative grid grid-cols-[40px_1fr] gap-5 pb-5 last:pb-0 md:gap-8">
              <div className="flex justify-center pt-9">
                <span className="how-dot relative z-10 h-3 w-3 rounded-full ring-4 ring-charcoal" aria-hidden="true" />
              </div>
              <div className="how-card glass relative overflow-hidden rounded-[22px] p-6 transition-[opacity,box-shadow,transform] duration-300 md:p-8">
                <div
                  aria-hidden="true"
                  className="how-sheen pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_0%,rgba(240,122,46,0.14),transparent_55%)]"
                />
                <div className="relative flex items-start gap-6">
                  <span aria-hidden="true" className="how-num hidden font-serif text-[52px] font-light leading-none md:block">
                    {s.n}
                  </span>
                  <div className="min-w-0">
                    <p className="eyebrow text-copper-light md:hidden">Step {s.n}</p>
                    <h3 className="mt-2 font-serif text-[clamp(1.5rem,2.4vw,2rem)] leading-tight text-ivory md:mt-0">{s.t}</h3>
                    <p className="mt-3 max-w-[40rem] text-[16px] leading-relaxed text-ivory/65">{s.d}</p>
                    <ul className="mt-5 flex flex-wrap gap-2">
                      {s.chips.map((c) => (
                        <li
                          key={c}
                          className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1 font-mono text-[11.5px] text-ivory/70"
                        >
                          {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
