"use client";

import { useEffect, useState } from "react";
import ScrollLink from "./ScrollLink";
import { BRAND_NAME, GET_STARTED_HREF, LOGIN_HREF, NAV_LINKS } from "@/lib/config";

/**
 * Morphing floating navbar, adapted from 21st.dev "Morphing Scroll Navbar" (laziekiki):
 * full width at rest, a blurred floating capsule once scrolled, compact while scrolling down,
 * restored on the way up. Tracks the active section and reading progress. Styles: .nav-* in globals.css.
 */
export default function Nav() {
  const [atTop, setAtTop] = useState(true);
  const [down, setDown] = useState(false);
  const [progress, setProgress] = useState(0);
  const [active, setActive] = useState("");

  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const delta = y - lastY;
      lastY = y;
      setAtTop(y < 8);
      if (delta > 4) setDown(true);
      else if (delta < -4) setDown(false);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, y / max) : 0);
      const marker = window.innerHeight * 0.34;
      let next = "";
      for (const l of NAV_LINKS) {
        const s = document.querySelector(l.href);
        if (s && s.getBoundingClientRect().top <= marker) next = l.href;
      }
      setActive(next);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  const floating = !atTop;
  const compact = floating && down;

  return (
    <>
      <div className="nav-progress" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      <header className={`nav${floating ? " is-floating" : ""}${compact ? " is-compact" : ""}`}>
        <nav aria-label="Primary" className="nav-shell">
          <ScrollLink href="#top" className="nav-brand flex shrink-0 items-center gap-2.5" aria-label={`${BRAND_NAME}, back to top`}>
            <span className="relative block h-[18px] w-[18px]" aria-hidden="true">
              <span className="absolute inset-0 border border-ivory/80" />
              <span className="absolute left-[5px] top-[5px] h-[8px] w-[8px] bg-copper" />
            </span>
            <span className="font-serif text-[19px] tracking-tight text-ivory">{BRAND_NAME}</span>
          </ScrollLink>

          <ul className="nav-links hidden lg:flex">
            {NAV_LINKS.map((l) => (
              <li key={l.href}>
                <ScrollLink href={l.href} aria-current={active === l.href ? "location" : undefined}>
                  {l.label}
                </ScrollLink>
              </li>
            ))}
          </ul>

          <div className="flex shrink-0 items-center gap-3">
            <a
              href={LOGIN_HREF}
              className="whitespace-nowrap px-2 py-1.5 text-[13.5px] font-medium text-ivory/80 transition-colors hover:text-ivory"
            >
              Sign in
            </a>
            <a href={GET_STARTED_HREF} className="btn btn-primary nav-cta shrink-0 !px-5 !py-2.5 !text-[14px]">
              Get Started
            </a>
          </div>
        </nav>
      </header>
    </>
  );
}
