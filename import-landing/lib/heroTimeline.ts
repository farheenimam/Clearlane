import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { BEATS as B, HERO, LAYOUT, LOG_DURATIONS, LOG_LINES, STEPS, type SceneState } from "./hero";

type Beat = readonly [number, number];
const at = (b: Beat) => b[0];
const len = (b: Beat) => b[1] - b[0];

type Opts = {
  root: HTMLElement;
  state: SceneState;
  mode: "full" | "mobile";
  active: { current: boolean };
};

const FIELD_ORDER = ["consignee", "qty", "weight", "value", "container"] as const;
const FIELD_ON = { backgroundColor: "rgba(240,122,46,0.12)", boxShadow: "inset 0 0 0 1px rgba(240,122,46,0.75)" };

/**
 * ONE master timeline, scrubbed by scroll while the hero is pinned.
 * Beat timings live in lib/hero.ts. Call inside gsap.context so everything reverts on unmount.
 */
export function buildHeroTimeline({ root, state, mode, active }: Opts) {
  gsap.registerPlugin(ScrollTrigger);

  const q = gsap.utils.selector(root);
  const mobile = mode === "mobile";
  const L = mobile ? LAYOUT.mobile : LAYOUT.desktop;
  const docs = q(".h-doc") as HTMLElement[];
  const logLines = q(".h-log-line") as HTMLElement[];

  /* ---------------- HUD: step label and progress line ---------------- */
  const label = root.querySelector<HTMLElement>(".h-hud-label");
  const fill = root.querySelector<HTMLElement>(".h-hud-line");
  let lastStep = -1;
  const hud = (p: number) => {
    const t = p * HERO.total;
    let idx = 0;
    STEPS.forEach((s, i) => {
      if (t >= s.at) idx = i;
    });
    if (idx !== lastStep && label) {
      lastStep = idx;
      label.textContent = `0${idx + 1} / 0${STEPS.length}  ${STEPS[idx].name}`;
    }
    if (fill) fill.style.transform = `scaleY(${p})`;
  };
  hud(0);

  /* ---------------- initial states ---------------- */
  gsap.set(docs, {
    xPercent: -50,
    yPercent: -50,
    x: L.docStart.x,
    y: L.docStart.y,
    rotation: 0,
    rotationX: 55,
    transformPerspective: 900,
    scale: 0.5,
    autoAlpha: 0,
  });
  gsap.set(q(".h-log-badge"), { autoAlpha: 0, scale: 0.6 });
  gsap.set(q(".h-bay"), { autoAlpha: 0, rotateX: 62, scale: 1.25, transformPerspective: 1400, transformOrigin: "50% 60%" });
  gsap.set(q(".h-bay-slot"), { opacity: 0 });
  gsap.set(q(".h-bay-hit"), { opacity: 0 });
  gsap.set(q(".h-bay-label"), { opacity: 0, y: 10 });
  gsap.set(q(".h-space"), { autoAlpha: 0 });
  gsap.set(q(".h-log"), { autoAlpha: 0 });
  gsap.set(q(".h-mm-wrap"), { autoAlpha: 0 });
  gsap.set(q(".h-mm-a"), { autoAlpha: 0, y: -26 });
  gsap.set(q(".h-mm-b"), { autoAlpha: 0, y: 26 });
  gsap.set(q(".h-mm-line"), { scaleY: 0, transformOrigin: "50% 0%" });
  gsap.set(q(".h-mm-dot"), { scale: 0 });
  gsap.set(q(".h-verdict"), { autoAlpha: 0, y: 16 });
  gsap.set(q(".h-dash"), {
    xPercent: -50,
    yPercent: -50,
    autoAlpha: 0,
    y: "36vh",
    rotateX: 22,
    scale: 0.92,
    transformPerspective: 1400,
    transformOrigin: "50% 100%",
  });
  gsap.set(q(".h-f"), { boxShadow: "inset 0 0 0 1px rgba(240,122,46,0)" });
  logLines.forEach((l) => (l.textContent = ""));

  /* ---------------- master timeline ---------------- */
  const tl = gsap.timeline({
    defaults: { ease: "power2.inOut" },
    scrollTrigger: {
      trigger: root,
      start: "top top",
      end: () => `+=${Math.round((window.innerHeight * (mobile ? HERO.scrollVh.mobile : HERO.scrollVh.desktop)) / 100)}`,
      pin: true,
      scrub: HERO.scrub,
      anticipatePin: 1,
      // the pin is created after the section triggers below it; measure it first so their offsets include its spacer
      refreshPriority: 1,
      invalidateOnRefresh: true,
      onUpdate: (self) => hud(self.progress),
      onToggle: (self) => {
        active.current = self.isActive;
      },
    },
  });
  tl.set({}, {}, HERO.total); // pin the total length of the timeline

  /* 1. SHIP GLIDES BY. The ship footage is scrubbed frame by frame with scroll, with a slow push in. */
  const video = root.querySelector<HTMLVideoElement>(".h-video");
  if (video) {
    // iOS only paints seeked frames once the video has played at least once
    video.play().then(() => video.pause()).catch(() => {});
    const v = { p: 0 };
    tl.to(
      v,
      {
        p: 1,
        duration: len(B.ship),
        ease: "none",
        onUpdate: () => {
          const d = video.duration;
          if (d) video.currentTime = v.p * (d - 0.05);
        },
      },
      at(B.ship),
    );
    tl.fromTo(video, { scale: 1.02 }, { scale: 1.12, duration: len(B.ship) + 4, ease: "none" }, at(B.ship));
    tl.to(q(".h-video-wrap"), { autoAlpha: 0, duration: len(B.canvasOut1) }, at(B.canvasOut1));
  }
  tl.to(state, { ship: 85, duration: len(B.ship), ease: "sine.inOut" }, at(B.ship));
  tl.to(q(".h-headline"), { autoAlpha: 0, y: -30, duration: len(B.headlineOut), ease: "power1.in" }, at(B.headlineOut));

  /* 2. BAY PLAN LIGHTS THE SLOT. The view tilts to a flat top down schematic. */
  tl.to(q(".h-bay"), { autoAlpha: 1, duration: len(B.bayIn) }, at(B.bayIn));
  tl.to(q(".h-bay"), { rotateX: 0, scale: 1, duration: len(B.bayIn) + 4, ease: "power3.out" }, at(B.bayIn));
  // 2. INTAKE (classes kept from the old bay plan): messages arrive one by one, then each document is identified
  tl.to(q(".h-bay-label"), { opacity: 1, y: 0, duration: 2.5 }, at(B.bayIn) + 0.5);
  tl.to(q(".h-bay-slot"), { opacity: 1, duration: 1.4, stagger: { each: 0.9 }, ease: "power1.out" }, at(B.bayIn) + 1.5);
  tl.to(q(".h-bay-slot"), { opacity: 0.6, duration: 3 }, at(B.slotLight));
  tl.to(q(".h-bay-hit"), { opacity: 1, duration: len(B.slotLight) }, at(B.slotLight));
  tl.to(state, { cam: 2, duration: len(B.camHidden), ease: "none" }, at(B.camHidden));
  tl.to(q(".h-bay"), { autoAlpha: 0, rotateX: 40, scale: 0.92, duration: len(B.bayOut) }, at(B.bayOut));

  /* 3. CRANE LOWERS THE BOX. Slow, weighty, no bounce. */
  tl.to(state, { canvas: 1, duration: len(B.canvasIn) }, at(B.canvasIn));
  tl.to(state, { drop: 1, duration: len(B.drop), ease: "power2.inOut" }, at(B.drop));
  tl.to(state, { lift: 1, duration: len(B.lift), ease: "power1.inOut" }, at(B.lift));

  /* 4. CONTAINER OPENS. Doors swing, three documents rise out and float. */
  tl.to(state, { cam: 3, duration: len(B.camClose) }, at(B.camClose));
  tl.to(state, { doors: 1, duration: len(B.doors) }, at(B.doors));
  tl.to(state, { glow: 1, duration: 10 }, at(B.doors));
  docs.forEach((el, i) => {
    const f = L.docFloat[i];
    tl.to(el, { x: f.x, y: f.y, rotation: f.r, rotationX: 0, scale: 1, autoAlpha: 1, duration: len(B.docsRise), ease: "power3.out" }, at(B.docsRise) + i * 1.1);
  });

  /* 5. EXTRACTION. Documents drift into a dark processing space, fields light up in copper. */
  tl.to(q(".h-space"), { autoAlpha: 1, duration: len(B.space) }, at(B.space));
  tl.to(state, { canvas: 0, glow: 0, duration: len(B.space) }, at(B.space));
  docs.forEach((el, i) => {
    const f = L.docExtract[i];
    tl.to(el, { x: f.x, y: f.y, rotation: f.r, scale: L.extractScale, duration: len(B.extract) - 2 }, at(B.extract) + i * 0.8);
  });
  const per = len(B.fields) / FIELD_ORDER.length;
  FIELD_ORDER.forEach((f, i) => {
    tl.to(q(`.h-f[data-f="${f}"]`), { ...FIELD_ON, duration: 1.2, ease: "power1.out" }, at(B.fields) + i * per);
  });

  /* 6. CROSS-CHECK. Result lines type in beside the documents; each badge pops as its line starts. */
  tl.to(q(".h-log"), { autoAlpha: 1, duration: 1.5 }, at(B.log) - 1.5);
  const badges = q(".h-log-badge") as HTMLElement[];
  let cursor = at(B.log);
  LOG_LINES.forEach((text, i) => {
    tl.to(badges[i], { autoAlpha: 1, scale: 1, duration: 0.6, ease: "back.out(2)" }, cursor);
    const proxy = { n: 0 };
    const dur = LOG_DURATIONS[i];
    tl.to(
      proxy,
      {
        n: text.length,
        duration: dur,
        ease: "none",
        onUpdate: () => {
          logLines[i].textContent = text.slice(0, Math.round(proxy.n));
        },
      },
      cursor,
    );
    cursor += dur;
  });

  /* 7. MISMATCH. Two values are pulled out and joined by a copper line, verdict resolves. */
  tl.to(docs, { autoAlpha: 0.14, scale: 0.86, duration: 4, stagger: 0.2 }, at(B.mismatch));
  tl.to(q(".h-log"), { opacity: 0.25, duration: 4 }, at(B.mismatch));
  tl.to(q(".h-mm-wrap"), { autoAlpha: 1, duration: 2 }, at(B.mismatch) + 1);
  tl.to(q(".h-mm-a"), { autoAlpha: 1, y: 0, duration: 2.5 }, at(B.mismatch) + 1.5);
  tl.to(q(".h-mm-b"), { autoAlpha: 1, y: 0, duration: 2.5 }, at(B.mismatch) + 2);
  tl.to(q(".h-mm-line"), { scaleY: 1, duration: 2.5, ease: "power2.out" }, at(B.mismatch) + 3);
  tl.to(q(".h-mm-dot"), { scale: 1, duration: 1.2, ease: "back.out(2)" }, at(B.mismatch) + 5);
  tl.to(q(".h-verdict"), { autoAlpha: 1, y: 0, duration: 2.5 }, at(B.mismatch) + 6.5);

  /* 8. FLOATING DASHBOARD. Everything else clears, the dashboard emerges, then the hero unpins. */
  tl.to([...docs, ...q(".h-log"), ...q(".h-mm-wrap")], { autoAlpha: 0, duration: 3 }, at(B.dashboard) - 1.5);
  tl.to(q(".h-dash"), { autoAlpha: 1, y: 0, rotateX: 4, scale: 1, duration: len(B.dashboard), ease: "power3.out" }, at(B.dashboard));

  return tl;
}
