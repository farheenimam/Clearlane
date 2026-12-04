import Doc from "../Doc";
import HeroCopy from "./HeroCopy";

/** prefers-reduced-motion fallback: one composed frame of the three documents and the Fix first verdict. */
export default function HeroStatic() {
  return (
    <section id="top" aria-labelledby="hero-title" className="hero-sky relative overflow-hidden pb-24 pt-32">
      <div className="mx-auto max-w-content px-6">
        <HeroCopy flow />

        <div className="mt-16 grid gap-6 text-[13px] md:grid-cols-3">
          <Doc kind="inv" mark={{ field: "qty", note: "1,200 units" }} className="-rotate-[1.5deg]" />
          <Doc kind="pl" mark={{ field: "qty", note: "1,000 units" }} className="rotate-[1deg]" />
          <Doc kind="bl" className="-rotate-[0.5deg]" />
        </div>

        <div className="mt-12 flex flex-wrap items-center gap-6 border-t border-ivory/15 pt-8">
          <span className="inline-flex items-center gap-3 rounded-full bg-copper-btn px-6 py-3 font-serif text-2xl text-ivory">
            <span className="h-2.5 w-2.5 rounded-full bg-signal" aria-hidden="true" />
            Fix first
          </span>
          <p className="max-w-xl font-mono text-[13px] leading-relaxed text-ivory/80">
            MISMATCH: invoice 1,200 units / packing list 1,000 units. Ask the supplier to correct the packing list.
          </p>
        </div>
      </div>
    </section>
  );
}
