/**
 * HERO TUNING FILE
 * ----------------
 * Everything that controls the pinned hero timing and layout lives here.
 * The master timeline in lib/heroTimeline.ts reads BEATS, LAYOUT and HERO.
 *
 * Timeline units: 0 to HERO.total. The whole timeline is scrubbed across the pinned scroll
 * distance, so a beat that spans 10 units uses 10 percent of the scroll length.
 */

export type SceneState = {
  ship: number; // ship x position in world units (-80 offscreen left, 85 offscreen right)
  cam: number; // camera key pose: 0 sea, 1 sea pushed in, 2 quay wide, 3 close on container
  canvas: number; // opacity of the 3D or 2D scene layer
  drop: number; // container lowering, 0 hanging high, 1 landed
  lift: number; // spreader lifting away after landing
  doors: number; // container doors, 0 closed, 1 open
  glow: number; // copper light inside the container
};

export const initialState: SceneState = {
  ship: -80,
  cam: 0,
  canvas: 0, // the ship video owns the arrival beat; the scene fades in after the bay plan
  drop: 0,
  lift: 0,
  doors: 0,
  glow: 0,
};

export const HERO = {
  /** Pinned scroll length in viewport heights. */
  scrollVh: { desktop: 700, mobile: 450 },
  /** Seconds of smoothing between scrollbar and animation. 0 = locked to scroll. */
  scrub: 0.8,
  total: 100,
} as const;

type Beat = readonly [number, number];

export const BEATS = {
  // 1. Ship glides by
  ship: [0, 22] as Beat,
  headlineOut: [7, 15] as Beat,
  canvasOut1: [20, 26] as Beat,
  // 2. Bay plan lights the slot
  bayIn: [21, 28] as Beat,
  slotLight: [27, 31] as Beat,
  bayOut: [34, 38] as Beat,
  camHidden: [22, 34] as Beat, // camera repositions while the bay plan covers the scene
  canvasIn: [33, 38] as Beat,
  // 3. Crane lowers the box
  drop: [36, 48] as Beat,
  lift: [48, 52] as Beat,
  // 4. Container opens, documents rise
  camClose: [46, 58] as Beat,
  doors: [48, 56] as Beat,
  docsRise: [52, 62] as Beat,
  // 5. Extraction in a dark processing space
  space: [60, 70] as Beat,
  extract: [62, 74] as Beat,
  fields: [63, 73] as Beat,
  // 6. Verification log
  log: [68, 80] as Beat,
  // 7. Mismatch and verdict
  mismatch: [80, 90] as Beat,
  // 8. Floating dashboard
  dashboard: [91, 98] as Beat,
} as const;

/** Step label in the fixed hero UI. `at` is the timeline unit where the label switches. */
export const STEPS = [
  { name: "Arrival", at: 0 },
  { name: "Intake", at: 20 },
  { name: "Unload", at: 34 },
  { name: "Documents", at: 52 },
  { name: "Verification", at: 68 },
  { name: "Result", at: 88 },
] as const;

/** Cross-check results typed in step 05. LOG_TONES sets each line's badge (same order). */
export const LOG_LINES = [
  "Consignee matches importer NTN",
  "Container and seal numbers agree",
  "Gross weight 1,150 kg on all three",
  "PSQCA certificate not found",
  "Quantity: invoice 1,200 / packing list 1,000",
] as const;
export const LOG_TONES = ["ok", "ok", "ok", "warn", "block"] as const;

/** Typing duration of each log line, in timeline units. Should add up to the log beat length. */
export const LOG_DURATIONS = [2, 2, 2, 2, 4] as const;

type Pose = { x: string; y: string; r: number };
type Layout = {
  docStart: Pose;
  docFloat: Pose[];
  docExtract: Pose[];
  extractScale: number;
};

/** Document positions, measured from the centre of the stage. */
export const LAYOUT: { desktop: Layout; mobile: Layout } = {
  desktop: {
    docStart: { x: "0vw", y: "10vh", r: 0 },
    docFloat: [
      { x: "-22vw", y: "-5vh", r: -8 },
      { x: "0vw", y: "-10vh", r: 0 },
      { x: "22vw", y: "-5vh", r: 8 },
    ],
    docExtract: [
      { x: "-35vw", y: "-4vh", r: -3 },
      { x: "-16.5vw", y: "2vh", r: 2 },
      { x: "2vw", y: "-3vh", r: 4 },
    ],
    extractScale: 0.9,
  },
  mobile: {
    docStart: { x: "0vw", y: "10vh", r: 0 },
    docFloat: [
      { x: "-24vw", y: "-8vh", r: -8 },
      { x: "0vw", y: "-13vh", r: 0 },
      { x: "24vw", y: "-8vh", r: 8 },
    ],
    docExtract: [
      { x: "-20vw", y: "-22vh", r: -4 },
      { x: "0vw", y: "-18vh", r: 0 },
      { x: "20vw", y: "-22vh", r: 4 },
    ],
    extractScale: 0.82,
  },
};
