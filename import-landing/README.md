# Import document verification landing page

Cinematic, scroll driven marketing page. Next.js 14, Tailwind, GSAP ScrollTrigger, Lenis, Three.js.

## Run it

```
npm install
npm run dev
```

Open http://localhost:3000. Fonts load from Google Fonts through next/font at build time, so the first run needs internet.

Status: this code was written without network access, so it has not been run in a browser. All 30 files pass a TypeScript syntax check. Expect to spend a short session tuning timing and the 3D lighting on first run (see below).

## Placeholders to replace

| What | Where |
| --- | --- |
| Product name, currently "Clearlane" | `lib/config.ts` (BRAND_NAME) |
| Final "Get Started" destination | `lib/config.ts` (CONTACT_HREF, currently "#") |
| Meta title and description | `lib/config.ts` (SITE) |
| Share image (Open Graph) | not included, add to `app/layout.tsx` metadata |

## Assets

No image files are required. Everything is code drawn.

| Asset | How it is made |
| --- | --- |
| Ship, crane, container, quay, sea | Low poly Three.js geometry in `components/hero/Scene3D.tsx` |
| Mobile port scene | Layered SVG in `components/hero/Scene2D.tsx` |
| Bay plan | SVG in `components/hero/BayPlan.tsx` |
| Paper documents | HTML and CSS in `components/Doc.tsx`, fictional data in `lib/docs.ts` |
| Fonts | Fraunces, Inter, JetBrains Mono, Noto Nastaliq Urdu (next/font) |

Optional upgrade, not built: if the 3D scene is too heavy on target phones or you want a more photographic look, replace it with a pre rendered image sequence drawn to a canvas from `state.ship`, `state.cam` and so on. The DOM layers would not change.

## Where each animation is controlled

| Animation | Control |
| --- | --- |
| All hero beat timings (ship, bay plan, crane, doors, documents, extraction, log, mismatch, dashboard) | `lib/hero.ts`, the `BEATS` object. Units run 0 to 100 across the pinned scroll |
| Hero scroll length and smoothing | `lib/hero.ts`, `HERO.scrollVh` and `HERO.scrub` |
| Hero step label thresholds | `lib/hero.ts`, `STEPS` |
| Document positions in each phase | `lib/hero.ts`, `LAYOUT` (desktop and mobile) |
| Log text and typing speed | `lib/hero.ts`, `LOG_LINES` and `LOG_DURATIONS` |
| Hero timeline itself (what tweens what) | `lib/heroTimeline.ts`, numbered 1 to 8 to match the brief |
| Camera key poses, light intensities, ship and crane size | top of `components/hero/Scene3D.tsx` |
| Mobile parallax and push in | `components/hero/Scene2D.tsx` tick function |
| Reduced motion frame | `components/hero/HeroStatic.tsx` |
| Generic scroll reveals (all sections) | `lib/useSectionAnim.ts`, the `REVEAL` object |
| Problem section stamps | `components/sections/Problem.tsx` |
| How it works line draw | `components/sections/How.tsx`, LINE_START and LINE_END |
| Document connector lines | `.link-path` in `app/globals.css` |
| Compliance diagram stagger | `components/sections/Compliance.tsx`, STAGGER, and `.flow-node` in `app/globals.css` |
| WhatsApp message sequence | `components/sections/WhatsApp.tsx`, CHAT_START, CHAT_END and the timeline in the same file |
| Final copper line | `components/sections/FinalCta.tsx` |
| Smooth scroll feel | `components/SmoothScroll.tsx` (Lenis duration and easing) |

## Behaviour notes

- Desktop and tablet: Three.js scene. Phones under 768px wide: layered 2D scene with a shorter scroll (450vh instead of 700vh).
- prefers-reduced-motion: no Lenis, no pin, no animation. The hero becomes one composed frame of the three documents and the Fix first verdict, and sections show their final state.
- If WebGL is unavailable, the 3D layer is skipped and the rest of the hero story still plays.
- The 3D renderer pauses when the hero is not on screen and skips drawing while the canvas is faded out.
- The scene hands over to the bay plan with a tilt and crossfade while the camera repositions out of sight. It is one camera in the world, but the view is covered during that move, so it is not a literal unbroken shot.

## Brand and accessibility

- Three colours only: Charcoal #202B32, Ivory #F3F0E8, Copper #B85C38, with shades and tints. Red #C0392B is used for mismatch status. Muted green appears only in the sample dashboard.
- Contrast: Burnt Copper on ivory text is about 4.0:1, below AA for small text. The button fill uses a slightly darker copper shade (`copper.btn`, about 4.8:1 with ivory text). Small copper text uses `copper.deep` on ivory and `copper.light` on charcoal. Red is used as a dot beside text on charcoal, not as text.
- Semantic headings, skip link, visible focus rings, alt style summaries (`sr-only` text for the hero animation), keyboard operable controls. Urdu blocks use `dir="rtl" lang="ur"`.
- Compliance wording: the page says "checks against the requirements", states that the tool is independent, and does not claim integration, legal advice or guaranteed clearance. The label and artwork check and hold risk estimates are not presented as features.
- The compliance diagram example (mobile phone, HS 8517.13, PTA) is marked illustrative. Confirm it, or swap it, before launch.
- The hero dashboard is original in layout. The reference images were used for tone only. Sample data throughout is fictional.
