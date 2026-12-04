"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import Arrow from "../Arrow";
import ScrollLink from "../ScrollLink";
import { GET_STARTED_HREF, LOGIN_HREF } from "@/lib/config";
import { useSectionAnim } from "@/lib/useSectionAnim";

/** SECTION 09: Final call to action. One lit glass panel, an orange line drawing in. */
export default function FinalCta() {
  const ref = useRef<HTMLElement>(null);
  useSectionAnim(ref, (q) => {
    gsap.from(q(".final-line"), {
      scaleX: 0,
      transformOrigin: "left center",
      duration: 1.6,
      ease: "power3.out",
      scrollTrigger: { trigger: q(".final-line")[0], start: "top 90%", once: true },
    });
  });

  return (
    <section ref={ref} id="get-started" aria-labelledby="final-title" className="section py-28 md:py-40">
      <div className="mx-auto max-w-content px-6">
        <div className="glass relative isolate overflow-hidden rounded-[36px] px-7 py-20 md:px-16 md:py-28" data-r>
          <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10" />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 -z-10 h-[80%] bg-[radial-gradient(ellipse_at_50%_100%,rgba(240,122,46,0.32),transparent_65%)]"
          />
          <div
            aria-hidden="true"
            className="absolute -left-20 -top-20 -z-10 h-[420px] w-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(61,123,255,0.22),transparent)] blur-2xl"
          />
          <div aria-hidden="true" className="absolute inset-x-16 top-0 h-px bg-gradient-to-r from-transparent via-copper-light/70 to-transparent" />

          <p className="eyebrow text-copper-light">Get started</p>
          <h2
            id="final-title"
            className="h2 mt-6 max-w-[16ch] !text-[clamp(2.6rem,6.4vw,6rem)] !leading-[0.98]"
          >
            Catch document errors <em>before</em> they become shipment delays.
          </h2>

          <div className="final-line mt-12 h-px w-44 bg-gradient-to-r from-copper to-transparent" aria-hidden="true" />

          <p className="lede mt-8 max-w-[34rem] !text-[clamp(1.05rem,1.4vw,1.2rem)]">
            Verify supplier documents, resolve discrepancies and get every shipment ready for customs filing.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <a href={GET_STARTED_HREF} className="btn btn-primary">
              Get Started <Arrow />
            </a>
            <a href={LOGIN_HREF} className="btn btn-ghost-dark">
              Sign in
            </a>
            <ScrollLink
              href="#how-it-works"
              className="px-2 text-[14px] font-medium text-ivory/75 underline-offset-4 transition-colors hover:text-copper-light hover:underline"
            >
              See how it works
            </ScrollLink>
          </div>
        </div>
      </div>
    </section>
  );
}
