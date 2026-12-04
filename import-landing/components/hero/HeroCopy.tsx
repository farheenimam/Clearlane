import ScrollLink from "../ScrollLink";
import Arrow from "../Arrow";
import { GET_STARTED_HREF, SITE } from "@/lib/config";

/** Hero headline block. `flow` renders it in normal flow for the static fallback. */
export default function HeroCopy({ flow = false }: { flow?: boolean }) {
  return (
    <div className={flow ? "relative" : "h-headline absolute inset-x-0 top-[18svh] z-[5] md:top-[22svh]"}>
      <div className={flow ? "" : "mx-auto max-w-content px-6"}>
        <h1 id="hero-title" className="font-serif text-[clamp(2.7rem,7.4vw,6.6rem)] font-light leading-[0.96] tracking-[-0.02em] text-ivory [text-shadow:0_2px_40px_rgba(0,0,0,0.45)]">
          Import documents.
          <span className="block bg-[linear-gradient(90deg,#f3f0e8_0%,#ffb27f_55%,#f07a2e_100%)] bg-clip-text pb-[0.08em] italic text-transparent">
            Verified before customs.
          </span>
        </h1>
        <p className="mt-7 max-w-[34rem] text-[clamp(1rem,1.25vw,1.15rem)] leading-relaxed text-ivory/80 [text-shadow:0_1px_20px_rgba(0,0,0,0.5)]">
          {SITE.supporting}
        </p>
        <div className="mt-9 flex flex-wrap items-center gap-4">
          <a href={GET_STARTED_HREF} className="btn btn-primary">
            Get Started <Arrow />
          </a>
          <ScrollLink href="#how-it-works" className="btn btn-ghost-dark">
            Explore How It Works
          </ScrollLink>
        </div>
      </div>
    </div>
  );
}
