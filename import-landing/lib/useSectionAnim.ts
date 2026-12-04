"use client";

import { useEffect, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/**
 * Shared scroll reveal for sections 02 to 09.
 *  - Every element with `data-r` fades and translates in once (optional `data-d` = delay in seconds).
 *  - `build` receives a scoped selector for any extra, section specific animation.
 * Nothing is created when the visitor prefers reduced motion, so content simply stays visible.
 *
 * Reveal tuning: y distance, duration, ease and trigger start are the four values below.
 */
export const REVEAL = { y: 28, duration: 0.9, ease: "power3.out", start: "top 88%" } as const;

export function useSectionAnim(
  ref: RefObject<HTMLElement>,
  build?: (q: gsap.utils.SelectorFunc, el: HTMLElement) => void,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia(el);
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const q = gsap.utils.selector(el);
      (q("[data-r]") as HTMLElement[]).forEach((n) => {
        gsap.from(n, {
          y: REVEAL.y,
          autoAlpha: 0,
          duration: REVEAL.duration,
          ease: REVEAL.ease,
          delay: Number(n.dataset.d || 0),
          clearProps: "transform", // hand transform back to CSS so hover lifts work after the reveal
          scrollTrigger: { trigger: n, start: REVEAL.start, once: true },
        });
      });
      build?.(q, el);
    });
    return () => mm.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
