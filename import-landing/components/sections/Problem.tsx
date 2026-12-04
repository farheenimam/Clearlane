"use client";

import { useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import { useSectionAnim } from "@/lib/useSectionAnim";

/** SECTION 03: The problem we solve (charcoal). Stamps thump in after each card reveals. */

const Stamp = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <span className={`stamp absolute ${className}`} data-stamp>
    {children}
  </span>
);

const Tag = ({ children }: { children: ReactNode }) => (
  <p className="font-mono text-[0.7em] uppercase tracking-[0.14em] text-charcoal/65">{children}</p>
);

const SNIPPETS: Record<string, ReactNode> = {
  inconsistent: (
    <>
      <div className="paper absolute left-5 top-5 w-[64%] -rotate-2 !p-3 text-[11px]">
        <Tag>Commercial invoice</Tag>
        <p className="mt-1 font-mono">Consignee: Karachi Home Imports (Pvt) Ltd</p>
      </div>
      <div className="paper absolute bottom-5 right-5 w-[64%] rotate-[2deg] !p-3 text-[11px]">
        <Tag>Bill of lading</Tag>
        <p className="mt-1 font-mono">
          Consignee:{" "}
          <span className="underline decoration-copper decoration-2 underline-offset-2">Karachi Home Import Traders</span>
        </p>
      </div>
      <Stamp className="right-5 top-4 text-copper-light">Differs</Stamp>
    </>
  ),
  quantities: (
    <>
      <div className="paper absolute left-5 top-5 w-[70%] rotate-1 !p-3 text-[11px]">
        <Tag>Packing list</Tag>
        <p className="mt-1 flex justify-between font-mono">
          <span>Gross weight</span> <span>1,150 kg</span>
        </p>
        <p className="mt-1 flex justify-between font-mono">
          <span>Net weight</span>
          <span className="underline decoration-copper decoration-2 underline-offset-2">1,240 kg</span>
        </p>
      </div>
      <div className="paper absolute bottom-5 right-6 w-[52%] -rotate-[2deg] !p-3 text-[11px]">
        <Tag>Invoice</Tag>
        <p className="mt-1 font-mono">1,200 units</p>
      </div>
      <Stamp className="bottom-6 left-6 text-copper-light">Check</Stamp>
    </>
  ),
  missing: (
    <>
      <div className="paper absolute left-6 top-5 w-[72%] -rotate-1 !p-3 text-[11px]">
        <Tag>Bill of lading</Tag>
        <p className="mt-2 flex items-end gap-2 font-mono">
          Container no. <span className="flex-1 border-b border-dashed border-charcoal/50" />
        </p>
        <p className="mt-2 flex items-end gap-2 font-mono">
          Seal no. <span className="flex-1 border-b border-dashed border-charcoal/50" />
        </p>
      </div>
      <Stamp className="bottom-6 right-6 text-copper-light">Incomplete</Stamp>
    </>
  ),
  regulatory: (
    <>
      <div className="paper absolute left-5 top-5 w-[74%] rotate-[1.5deg] !p-3 text-[11px]">
        <Tag>Documents uploaded</Tag>
        <p className="mt-2 font-mono">[x] Commercial invoice</p>
        <p className="mt-1 font-mono">[x] Packing list</p>
        <p className="mt-1 font-mono">
          [ ] <span className="underline decoration-copper decoration-2 underline-offset-2">Certificate for this product</span>
        </p>
      </div>
      <Stamp className="bottom-5 right-5 text-copper-light">Not found</Stamp>
    </>
  ),
  manual: (
    <>
      <div className="paper absolute left-5 top-4 w-[78%] -rotate-1 !p-3 text-[11px]">
        <Tag>Line by line</Tag>
        {["Consignee", "Quantity", "Gross weight", "Container no."].map((l, i) => (
          <p key={l} className="mt-1.5 flex justify-between font-mono">
            <span>{l}</span>
            <span className={i < 2 ? "text-copper-deep" : "text-charcoal/30"}>{i < 2 ? "ticked" : "to do"}</span>
          </p>
        ))}
      </div>
      <Stamp className="bottom-4 right-5 text-copper-light">Again</Stamp>
    </>
  ),
  repeated: (
    <>
      <div className="paper absolute left-5 top-5 w-[68%] -rotate-[1.5deg] !p-3 text-[11px]">
        <p className="font-mono">Please resend the packing list.</p>
      </div>
      <div className="paper absolute right-5 top-[64px] w-[64%] rotate-[1deg] !p-3 text-[11px]">
        <p className="font-mono">Corrected file attached.</p>
      </div>
      <div className="paper absolute bottom-4 left-8 w-[68%] -rotate-1 !p-3 text-[11px]">
        <p className="font-mono">Quantity still differs.</p>
      </div>
      <Stamp className="bottom-5 right-4 text-copper-light">Repeat</Stamp>
    </>
  ),
};

const ITEMS = [
  { id: "inconsistent", t: "Consignee doesn't match", d: "The importer name on the bill of lading differs from the invoice and your NTN." },
  { id: "quantities", t: "Quantities and weights that don't add up", d: "Units, gross and net weight or package counts disagree across the three documents." },
  { id: "missing", t: "Missing shipment details", d: "Blank container or seal numbers in the paperwork your supplier prepared." },
  { id: "regulatory", t: "Missing PSQCA, PTA or DRAP permit", d: "The goods need an approval, but no matching certificate is in the file." },
  { id: "manual", t: "Hours of manual checking", d: "Comparing three documents line by line, by hand, for every shipment." },
  { id: "repeated", t: "Endless supplier back-and-forth", d: "Corrections lost in translation, round after round, until the documents agree." },
];

export default function Problem() {
  const ref = useRef<HTMLElement>(null);
  useSectionAnim(ref, (q) => {
    (q("[data-card]") as HTMLElement[]).forEach((card) => {
      const stamp = card.querySelector<HTMLElement>("[data-stamp]");
      if (!stamp) return;
      gsap.from(stamp, {
        scale: 1.9,
        autoAlpha: 0,
        duration: 0.45,
        ease: "power4.in",
        delay: 0.6,
        scrollTrigger: { trigger: card, start: "top 80%", once: true },
      });
    });
  });

  return (
    <section ref={ref} id="problem" aria-labelledby="problem-title" className="section py-28 md:py-40">
      <div aria-hidden="true" className="glow glow-blue right-[-8%] top-[-5%] h-[480px] w-[640px]" />
      <div className="mx-auto max-w-content px-6">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <p className="eyebrow text-copper-light" data-r>
              The problem we solve
            </p>
            <h2 id="problem-title" className="h2 mt-6 max-w-[20ch]" data-r>
              Small document errors become <em>costly</em> port holds.
            </h2>
          </div>
          <p className="lede lg:col-span-4" data-r data-d="0.1">
            Pakistan Customs has suspended clearance of consignments whose container-wise packing lists did not match
            the invoice. One wrong number now costs days at the port.
          </p>
        </div>

        <ul className="mt-16 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {ITEMS.map((it, i) => (
            <li key={it.id} data-card data-r data-d={String((i % 3) * 0.08)} className="glass glass-hover group rounded-[22px] p-3">
              <div className="relative h-[196px] overflow-hidden rounded-[16px] border border-white/5 bg-charcoal-900/70">
                <div aria-hidden="true" className="dot-grid absolute inset-0" />
                {SNIPPETS[it.id]}
              </div>
              <div className="px-3 pb-4 pt-6">
                <p className="font-mono text-[11px] tracking-[0.18em] text-copper-light/80">0{i + 1}</p>
                <h3 className="mt-2 font-serif text-[22px] leading-snug text-ivory">{it.t}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ivory/60">{it.d}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
