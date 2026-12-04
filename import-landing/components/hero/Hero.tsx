"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Doc from "../Doc";
import Intake from "./Intake";
import HeroCopy from "./HeroCopy";
import HeroDashboard from "./HeroDashboard";
import HeroStatic from "./HeroStatic";
import { initialState, LOG_LINES, LOG_TONES, STEPS, type SceneState } from "@/lib/hero";

const DOC_TAGS = { inv: "Commercial invoice · EN", pl: "Packing list · 中文", bl: "Bill of lading · EN" } as const;
const TONE = {
  ok: "border-signal-ok/40 bg-signal-ok/10 text-signal-ok",
  warn: "border-copper/50 bg-copper/10 text-copper-light",
  block: "border-signal/50 bg-signal/15 text-[#ff7a6b]",
} as const;
import { buildHeroTimeline } from "@/lib/heroTimeline";

const Scene3D = dynamic(() => import("./Scene3D"), { ssr: false });
const Scene2D = dynamic(() => import("./Scene2D"), { ssr: false });

type Mode = "full" | "mobile" | "reduced";

/** Decide how to render after mount: full 3D, 2D mobile, or the static reduced motion frame. */
function useMode(): Mode | null {
  const [mode, setMode] = useState<Mode | null>(null);
  useEffect(() => {
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sm = window.matchMedia("(max-width: 767px)");
    const calc = () => setMode(rm.matches ? "reduced" : sm.matches ? "mobile" : "full");
    calc();
    rm.addEventListener("change", calc);
    sm.addEventListener("change", calc);
    return () => {
      rm.removeEventListener("change", calc);
      sm.removeEventListener("change", calc);
    };
  }, []);
  return mode;
}

export default function Hero() {
  const mode = useMode();
  if (mode === "reduced") return <HeroStatic />;
  if (mode === null) {
    // server render and first paint: headline only, same position as the pinned hero
    return (
      <section id="top" className="hero-sky relative h-svh min-h-[560px] overflow-hidden">
        <HeroCopy />
      </section>
    );
  }
  return <HeroStage key={mode} mode={mode} />;
}

function HeroStage({ mode }: { mode: "full" | "mobile" }) {
  const root = useRef<HTMLElement>(null);
  const state = useRef<SceneState>({ ...initialState });
  const active = useRef(true);
  const mobile = mode === "mobile";

  useEffect(() => {
    if (!root.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      buildHeroTimeline({ root: root.current as HTMLElement, state: state.current, mode, active });
    }, root);
    // sections below were measured before this pin existed, so measure everything again
    // the pin is created after the section triggers below it: sort by refreshPriority so it is measured first
    const raf = requestAnimationFrame(() => {
      ScrollTrigger.sort();
      ScrollTrigger.refresh();
    });
    return () => {
      cancelAnimationFrame(raf);
      ctx.revert();
    };
  }, [mode]);

  return (
    <section
      ref={root}
      id="top"
      aria-labelledby="hero-title"
      className="hero-sky relative h-svh min-h-[560px] w-full overflow-hidden text-ivory"
    >
      {/* scene layer: 3D on desktop, layered 2D on mobile */}
      <div className="absolute inset-0 z-0">
        {mobile ? (
          <Scene2D state={state.current} active={active} />
        ) : (
          <Scene3D state={state.current} active={active} />
        )}
      </div>

      {/* arrival: real ship footage scrubbed by scroll, full bleed behind the headline, graded into the theme */}
      <div className="h-video-wrap pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="relative h-full w-full bg-charcoal-900">
          <video
            className="h-video h-full w-full object-cover [filter:contrast(1.04)_saturate(1.04)]"
            src="/hero/ship-hd.mp4"
            poster="/hero/ship-hd-poster.jpg"
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
          />
          {/* cool sky light from above, warm haze from the water, legibility scrims for the headline */}
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(40,80,170,0.28)_0%,rgba(40,80,170,0)_45%)] mix-blend-soft-light" />
          <div className="absolute inset-0 bg-[radial-gradient(70%_50%_at_75%_85%,rgba(240,122,46,0.18),transparent_70%)] mix-blend-screen" />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(6,7,8,0.86)_0%,rgba(6,7,8,0.5)_40%,rgba(6,7,8,0)_70%),linear-gradient(180deg,rgba(6,7,8,0.55)_0%,rgba(6,7,8,0)_24%,rgba(6,7,8,0)_66%,rgba(11,12,14,1)_100%)]" />
        </div>
      </div>

      {/* step 05 processing space: blue and orange light, a drifting perspective floor, a slow scan line */}
      <div className="h-space space-bg pointer-events-none absolute inset-0 z-[1] overflow-hidden" aria-hidden="true">
        <div className="hero-grid absolute inset-0 opacity-40" />
        <div className="space-floor" />
        <div className="space-scan" />
        <div className="absolute left-1/2 top-[38%] h-[46vh] w-[70vw] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(240,122,46,0.12),transparent)] blur-2xl" />
      </div>

      <Intake />

      {/* the three documents: identified tag, a scan beam while they are read */}
      <div className="pointer-events-none absolute inset-0 z-[3]" aria-hidden="true">
        {(["inv", "pl", "bl"] as const).map((k) => (
          <div
            key={k}
            className={`h-doc h-doc-${k} absolute left-1/2 top-1/2 w-[46vw] text-[10px] md:w-[clamp(150px,17vw,244px)] md:text-[clamp(8.5px,0.82vw,11.5px)]`}
          >
            <span className="glass absolute -top-[2.6em] left-0 inline-flex items-center gap-[0.6em] whitespace-nowrap rounded-full px-[0.9em] py-[0.35em] font-mono text-[0.85em] uppercase tracking-[0.12em] text-ivory/85">
              <span className="h-[0.5em] w-[0.5em] rounded-full bg-signal-ok shadow-[0_0_8px_rgba(111,165,130,0.9)]" />
              {DOC_TAGS[k]}
            </span>
            <div className="relative overflow-hidden rounded-[3px] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.95),0_0_0_1px_rgba(255,255,255,0.06)]">
              <Doc kind={k} compact={mobile} />
              <span className="doc-scan" />
            </div>
          </div>
        ))}
      </div>

      {/* cross-check results: one badge per line, typed in by the timeline */}
      <div
        className="h-log glass pointer-events-none absolute left-4 right-4 top-[58svh] z-[4] rounded-2xl p-5 text-[11px] md:left-auto md:right-[5vw] md:top-1/2 md:w-[30vw] md:-translate-y-1/2 md:text-[12.5px]"
        aria-hidden="true"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ivory/60">
            <span className="h-2 w-2 animate-pulse rounded-full bg-copper shadow-[0_0_10px_rgba(240,122,46,0.9)]" />
            Cross-check
          </p>
          <p className="font-mono text-[10px] text-ivory/40">3 documents · 42 fields</p>
        </div>
        <ul className="mt-3 space-y-1.5">
          {LOG_LINES.map((_, i) => (
            <li key={i} className="flex min-h-[2.1em] items-center gap-3 rounded-lg px-2 py-1 odd:bg-white/[0.02]">
              <span
                className={`h-log-badge w-[3.6em] shrink-0 rounded border py-[0.15em] text-center font-mono text-[0.78em] font-semibold tracking-[0.08em] ${TONE[LOG_TONES[i]]}`}
              >
                {LOG_TONES[i].toUpperCase()}
              </span>
              <p className="h-log-line font-mono text-ivory/90" />
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-3 font-mono text-[10px] uppercase tracking-[0.1em]">
          <span className="rounded-full border border-signal/40 px-2 py-0.5 text-signal">Blockers</span>
          <span className="rounded-full border border-copper/40 px-2 py-0.5 text-copper-light">Warnings</span>
          <span className="rounded-full border border-white/15 px-2 py-0.5 text-ivory/70">Pakistan permits</span>
        </div>
      </div>

      {/* mismatch: two values pulled out, joined by a copper line, then the verdict */}
      <div
        className="h-mm-wrap pointer-events-none absolute inset-0 z-[4] flex items-center justify-center pb-[6svh]"
        aria-hidden="true"
      >
        <div className="flex flex-col items-center">
          <div className="h-mm-a paper w-[min(300px,76vw)] !p-4 text-center">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-charcoal/65">Commercial Invoice</p>
            <p className="mt-1 font-mono text-[22px] text-charcoal">1,200 units</p>
          </div>
          <div className="relative h-[84px] w-px">
            <div className="h-mm-line absolute inset-0 bg-copper shadow-[0_0_14px_rgba(240,122,46,0.9)]" />
            <span className="h-mm-dot pulse-dot absolute left-1/2 top-1/2 -ml-[7px] -mt-[7px] h-[14px] w-[14px] rounded-full bg-signal" />
          </div>
          <div className="h-mm-b paper w-[min(300px,76vw)] !p-4 text-center">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-charcoal/65">Packing List</p>
            <p className="mt-1 font-mono text-[22px] text-charcoal">1,000 units</p>
          </div>
          <div className="h-verdict mt-8 flex flex-col items-center text-center">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-ivory/70">Verdict</p>
            <p className="mt-2 inline-flex rounded-full bg-[linear-gradient(180deg,#ff9a52,#e2691f)] px-9 py-3 font-serif text-[28px] text-charcoal shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_20px_60px_-15px_rgba(240,122,46,0.9)] md:text-[34px]">
              Fix first
            </p>
            <p className="glass mt-4 max-w-[min(440px,88vw)] rounded-xl px-4 py-2.5 text-[12.5px] leading-relaxed text-ivory/75">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-copper-light">Rule </span>
              Declared quantities must agree across invoice and packing list.{" "}
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-copper-light">Fix </span>
              Request a corrected packing list.
            </p>
          </div>
        </div>
      </div>

      <HeroDashboard />

      <HeroCopy />

      {/* fixed hero UI: thin copper progress line and the step label */}
      <div className="pointer-events-none absolute inset-y-0 left-0 z-[8] w-[2px] bg-ivory/10" aria-hidden="true">
        <div className="h-hud-line hud-line h-full w-full bg-copper" style={{ transform: "scaleY(0)" }} />
      </div>
      <p
        className="h-hud-label pointer-events-none absolute left-6 top-[84px] z-[8] font-mono text-[11px] uppercase tracking-[0.2em] text-ivory/75"
        aria-hidden="true"
      >
        {`01 / 0${STEPS.length}  ${STEPS[0].name}`}
      </p>

      <p className="sr-only">
        Scroll animation. A container ship passes a port. The importer sends the supplier&rsquo;s documents on WhatsApp
        and each is identified by type and language. A container is lowered and opened, and three documents rise out: a
        commercial invoice, a packing list and a bill of lading. The cross-check finds that the invoice says 1,200 units
        while the packing list says 1,000 units, and that a PSQCA certificate is missing. The verdict is Fix first, with
        the rule cited and a corrected packing list requested.
      </p>
    </section>
  );
}
