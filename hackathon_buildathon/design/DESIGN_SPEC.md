# DESIGN_SPEC — visual and motion language

Source: `ScreenRecording_11-24-2026 00-27-30_1.mp4` (project root; 37 s, 1170×2532 portrait, HEVC).
It is a phone recording of an Instagram Reel that films a monitor playing a flight-booking site, so the site
fills only the middle band of the frame. Frames: 1 fps plus manual crops of the site band at 18 timestamps,
saved in `design/frames/n_00.jpg` to `n_17.jpg` (contact sheets: `contact_A.jpg`, `contact_B.jpg`).
Scene-change detection (threshold 0.25) found **no hard cuts**: the whole piece is one continuous camera move
driven by scroll. Notification banners in the raw recording hold personal data and were excluded from the crops.

We borrow the **design language**, not the content. Nothing about flights, seats or the reference site's
layouts, copy or brand carries over.

## 1. What the reference does (observed)

| t (s) | Frame | What happens |
|---|---|---|
| 0–3 | n_00 | Exterior 3D aircraft at golden hour over clouds, fuselage cut away (X-ray) to show the cabin inside |
| 3–8 | n_01–n_03 | Camera rises to a top-down plan view, then dollies along the cutaway. Hovering a zone shows a small white tooltip card (label, title, price, green "available" dot) |
| 8–12 | n_04–n_05 | Camera dives through the roof into the cabin to a window seat. A **boarding-pass card** fades and scales in over the scene, with a **pill CTA bar** under it (filled orange primary, tiny uppercase microcopy, dark ghost secondary with →) |
| 12–17 | n_06–n_08 | Camera pulls up into the cabin plan again, hover picks a seat, flies back to a window. Same card, next tier |
| 17–22 | n_09–n_11 | **Chapter title** over full-bleed scene: tiny tracked label "CLASS 03 / 04", large title "First", one-line meta. Card recolours from orange to cream and gold for the higher tier |
| 22–29 | n_12–n_14 | Slow walk-through of the top tier interior. **Breadcrumb pill** at top ("THE RESIDENCE · Bedroom"), contextual pill CTA at bottom |
| 29–37 | n_15–n_17 | Pull-out to the exterior beauty shot, then back to the cutaway, so the loop closes |

## 2. Principles to carry over
1. **One continuous camera.** Scroll drives a single camera path through one 3D world. No page-section
   jumps, no hard cuts. Content arrives as overlays on top of the scene.
2. **Cutaway reveals the inside.** The hero object is opened to show its contents. This is the key idea we
   map to our domain: open the container, reveal the documents, inspect them.
3. **Chapters with a counter.** "01 / 04" style tracked micro-labels plus one large word. Progress is always
   legible.
4. **Physical cards over the scene.** Data is shown on a tactile ticket-like card (perforation, stub, barcode,
   big three-letter codes), not on a dashboard table.
5. **Pill CTA bar.** One primary action (filled accent), one microcopy question in tiny caps, one secondary
   ghost action with an arrow. Never more than two actions.
6. **Warm, light, cinematic.** Golden-hour light, cream and sand surfaces, soft shadows, accent orange.
   Tier escalation is shown by material (orange paper → cream and gold), not by new layouts.

## 3. Mapping to our product (Import Document Cross-Check)

| Reference | Ours |
|---|---|
| Aircraft cutaway over clouds | Container ship (low-poly, procedural) at golden hour on a calm sea, hull cut away to show stacked containers |
| Top-down cabin plan + hover tooltips | Top-down container stack. Hovering a container shows a tooltip with the **workflow step** it stands for (no shipment data) |
| Dive into cabin to window seat | Camera dives into one open container. Three paper documents (invoice, packing list, B/L) float up and a scan line passes over them |
| Boarding pass card | **Case pass** card in the app: big port codes (from the real extracted B/L), container no., HS code, verdict stamp. On the landing page the card shows only **product facts** (the four steps), never invented shipment values |
| Class chapters 01–04 | Workflow chapters: `01/04 Read` → `02/04 Cross-check` → `03/04 Comply` → `04/04 Clear` |
| Orange → gold tier material | Verdict material: **Clear** = cream and gold; **Fix first** = orange paper; **Hold risk** = deep red stamp on cream |
| Breadcrumb pill | Case breadcrumb pill: `CASE · Cross-check · Blockers` |
| Pill CTA bar | `[Approve fix message]  NOT SURE?  Override →` and similar on every decision point |

**No-mock-data rule applied to design:** the landing hero shows only the product's own steps and the PDF's
tier names. Every number, port, container or permit on any card in the app comes from the database.
Empty states are designed (an empty open container with "No cases yet — upload three documents").

## 4. Layout
- **Landing (`/`)**: fixed full-viewport `<canvas>` (react-three-fiber) under a scroll track about 500vh tall.
  Overlays are absolutely positioned and pinned per chapter. The last chapter docks into a real upload
  dropzone, so the hero ends in the product.
- **App (`/cases`, `/cases/[id]`)**: no 3D canvas (performance). A 12-column grid with max width 1280. The
  case view is a vertical story in the same chapter rhythm: Documents → Findings (three tier sections) →
  Compliance → Verdict → Supplier message → Re-check → Checklist → Audit.
- **Findings**: each finding is a horizontal **ticket**. Left stub shows the tier, severity and rule code.
  The body shows **two conflicting values side by side** with the source document chip under each. The
  right stub shows the citation chip and the override button. A perforation line separates the stubs.
- **Mobile**: tickets stack vertically (value A over value B), and the CTA bar becomes a sticky bottom sheet.
  Phone width uses a 16px gutter and never scrolls sideways.

## 5. Colour tokens (sampled from frames, then adjusted for contrast)
Light theme (default, like the reference):

| Token | Value | Use |
|---|---|---|
| `--bg` | `#F6F1E8` | cream page |
| `--surface` | `#FFFDF8` | cards |
| `--sand` | `#E6D5B8` | secondary surfaces, cabin-sand |
| `--bronze` | `#8A5A2B` | wood accents, dividers |
| `--ink` | `#1E1B18` | text, dark pills |
| `--ink-muted` | `#5E554B` | secondary text (≥4.5:1 on `--bg`) |
| `--accent` | `#E8601C` | primary orange (button text uses `--ink` or white at ≥4.5:1, verified in Lighthouse) |
| `--gold` | `#D9A43A` | "Clear" material |
| `--sky` | `#7FB2E0` | 3D sky / water only |
| `--blocker` | `#B42318` | tier 1 |
| `--warning` | `#B54708` | tier 2 |
| `--pk` | `#01411C` | tier 3, Pakistan-specific (flag green) |
| `--ok` | `#067647` | available / closed |

Dark theme: `--bg #14110E`, `--surface #1E1A16`, `--ink #F6F1E8`, with accents unchanged but adjusted for contrast.
Severity is never shown by colour alone: there is always an icon plus a text label.

## 6. Typography
- **Latin UI**: Geist (variable). Display titles 600 weight with −2% tracking, size `clamp(48px, 9vw, 128px)`.
- **Codes and values** (ports, container nos., weights, HS codes): Geist Mono with tabular numbers. This echoes the
  big "DXB → LAX" treatment.
- **Micro-labels**: 11px, 600 weight, uppercase, +14% tracking (the "BOARDING PASS / CLASS 03 / 04" style).
- **Urdu**: Noto Nastaliq Urdu with line-height 2.0 (Nastaliq needs it), `dir="rtl"`, and `lang="ur"`.
  Values inside Urdu text are wrapped in `<bdi>` so LTR IDs render correctly.
- **Chinese** (supplier message preview): Noto Sans SC, loaded only on that view.
- Fonts are self-hosted through `next/font` and subset.

## 7. Motion
- Easing: `cubic-bezier(0.22, 1, 0.36, 1)` (expo-out) for UI. Camera uses damped spring interpolation of
  scroll progress (lerp factor about 0.08 per frame) for the "heavy dolly" feel.
- Card entrance: opacity 0→1, `scale .96→1`, `y 16→0`, 500 ms, plus a 40 ms stagger on card children
  (codes first, then meta, then CTA bar).
- Chapter title: the label fades first, then the title rises with a slight blur (8px→0) over 700 ms.
- Hover tooltip on 3D objects: 150 ms fade, follows the pointer with lag.
- Scan line over documents during processing, tied to the **real** SSE status events
  (`received → reading → checking → done`), not a fake timer.
- Re-check: closed findings strike through and fold away (height collapse, 400 ms). Reopened findings shake once (±4px).
- `prefers-reduced-motion`: no camera path. Chapters become static images (pre-rendered posters of the scene),
  fades only, and no scan line animation (a progress bar instead).

## 8. 3D treatment
- react-three-fiber + drei. Low-poly procedural geometry (boxes with bevels for containers, extruded hull
  shape). **No downloaded models**, which keeps it light and avoids licence questions.
- Golden-hour `Environment` preset, one directional key light with soft shadows (`ContactShadows`), fog for depth.
- Cutaway uses clipping planes on the hull material.
- Budget: ≤ 60k triangles, ≤ 1.5 MB JS for the 3D chunk (gzip), 60 fps on a mid laptop, DPR capped at 1.5.
- Lazy-loaded with `next/dynamic` (`ssr:false`) after first paint and idle. Poster image (AVIF) shown first,
  and stays as the static fallback when WebGL is missing, reduced motion is set, or the device is low-power.

## 9. Components
`CasePass`, `FindingTicket`, `ValuePair`, `SourceChip`, `CitationChip` (opens source passage drawer with
URL, number, effective date, fetch date, hash), `ConfidenceBadge` (low-confidence fields are outlined in
amber with a "check this" label), `PillCTABar`, `ChapterTitle`, `BreadcrumbPill`, `StatusStream`,
`VerdictStamp`, `OverrideDialog` (reason required), `AuditTimeline`, `ChecklistSheet` (print-friendly),
`EmptyState`.

## 10. What we will NOT copy
The reference's video-quality renders (they look pre-rendered or baked) cannot be matched in real time
within a hackathon. We match the camera language, layout and material system, and we say so honestly in the demo.
