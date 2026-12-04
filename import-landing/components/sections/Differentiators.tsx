"use client";

import { useRef } from "react";
import { BRAND_NAME } from "@/lib/config";
import { useSectionAnim } from "@/lib/useSectionAnim";

/**
 * SECTION 08: Why it works. Comparison against the typical tools importers use today.
 * Competitors are deliberately unnamed: the product plan marks those facts as unconfirmed.
 */
const ROWS = [
  { k: "Timing", them: "Track the declaration during and after filing", us: "Checks every document before the GD is filed" },
  { k: "Whose documents", them: "Generate your own paperwork", us: "Validates the documents your foreign supplier made" },
  { k: "Pakistan rules", them: "No rule-level checks or citations", us: "Every flag cites the PSQCA, PTA, DRAP or Food Authority rule" },
  { k: "Supplier loop", them: "You chase the supplier yourself", us: "Drafts the fix in English or Chinese, then rechecks the revision" },
  { k: "Channel", them: "A new app or web dashboard to learn", us: "WhatsApp, in Urdu, with photos and voice notes" },
  { k: "Oversight", them: "Automated verdicts you cannot overrule", us: "Importer and clearing agent can override any verdict" },
  { k: "Hand-off", them: "Manual GD checklist prep by a paid service", us: "A pre-filled GD checklist for your clearing agent" },
];

export default function Differentiators() {
  const ref = useRef<HTMLElement>(null);
  useSectionAnim(ref);

  return (
    <section ref={ref} id="why" aria-labelledby="why-title" className="section py-28 md:py-40">
      <div aria-hidden="true" className="glow glow-orange right-[5%] top-[30%] h-[600px] w-[700px]" />
      <div aria-hidden="true" className="glow glow-blue left-[-10%] top-[10%] h-[500px] w-[600px]" />
      <div className="mx-auto max-w-content px-6">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="eyebrow text-copper-light" data-r>
              Why {BRAND_NAME}
            </p>
            <h2 id="why-title" className="h2 mt-6 max-w-[18ch]" data-r>
              Others track the declaration. We fix it <em>before</em> it&rsquo;s filed.
            </h2>
          </div>
          <p className="lede lg:col-span-5" data-r data-d="0.1">
            Spotting a mismatch is easy to copy. A maintained Pakistan rules table and a closed supplier loop are not.
            That is where we focus.
          </p>
        </div>

        <div className="glass mt-16 overflow-hidden rounded-[28px]" data-r>
          {/* header */}
          <div className="hidden grid-cols-[1fr_1.4fr_1.6fr] gap-6 border-b border-white/[0.08] px-8 py-5 font-mono text-[11px] uppercase tracking-[0.18em] md:grid">
            <span className="text-ivory/40">What matters</span>
            <span className="text-ivory/40">Typical tools today</span>
            <span className="flex items-center gap-2 text-copper-light">
              <span className="h-1.5 w-1.5 rounded-full bg-copper shadow-[0_0_10px_rgba(240,122,46,0.9)]" />
              {BRAND_NAME}
            </span>
          </div>
          <ul>
            {ROWS.map((r) => (
              <li
                key={r.k}
                className="group grid gap-2 border-b border-white/[0.06] px-6 py-5 transition-colors duration-300 last:border-0 hover:bg-white/[0.025] md:grid-cols-[1fr_1.4fr_1.6fr] md:items-center md:gap-6 md:px-8"
              >
                <span className="font-serif text-[20px] text-ivory">{r.k}</span>
                <span className="flex items-start gap-2.5 text-[14.5px] leading-relaxed text-ivory/45">
                  <span aria-hidden="true" className="mt-[3px] font-mono text-[12px] text-ivory/30">&times;</span>
                  <span>
                    <span className="sr-only">Typical tools: </span>
                    {r.them}
                  </span>
                </span>
                <span className="flex items-start gap-2.5 text-[15px] leading-relaxed text-ivory">
                  <span
                    aria-hidden="true"
                    className="mt-[2px] grid h-5 w-5 shrink-0 place-items-center rounded-full bg-copper/15 text-[11px] text-copper-light ring-1 ring-copper/40 transition-shadow duration-300 group-hover:shadow-[0_0_14px_rgba(240,122,46,0.6)]"
                  >
                    ✓
                  </span>
                  <span>
                    <span className="sr-only">{BRAND_NAME}: </span>
                    {r.us}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-5 font-mono text-[11.5px] text-ivory/40" data-r>
          Coming later: pack artwork checks for Urdu, halal and labelling rules before printing.
        </p>
      </div>
    </section>
  );
}
