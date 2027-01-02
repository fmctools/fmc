// The simulator: the fake watch state the canvas renders against (time, steps, accent colour)
// plus the list of data sources the current document actually reads, which is what the panel
// offers to override.
import { combine, createEvent, createStore, sample } from "effector";
import { collectIdsDoc, defaultSim, idValue, timeParts, type Sim } from "../core/document/sources";
import { restingCrown, turnCrown } from "../core/document/crown";
import { animatedIn, crownFrames, CLIPS, animOf, hasProc, RINGS } from "../core/document/proc";
import { $screen, $selected } from "./selection.model";
import { nextClip } from "../core/render/proc-scene";
import type { Point } from "../core/render/canvas";
import type { Doc } from "../core/document/doc";
import { $doc, docLoaded } from "./doc.model";

// ---- stores ----
export const $sim = createStore<Sim>(defaultSim());
// Sequences share a dial but reverse at their own endpoints.
const $crownCounts = combine($doc, $screen, (doc, screen) => {
  const layers = doc?.screens.find((s) => s.kind === screen)?.layers ?? [];

  return [...new Set(animatedIn(layers).map(crownFrames).filter(Boolean))];
});
export const $crownCount = $crownCounts.map((counts) => Math.max(0, ...counts));
/** Every data source appearing in the document, with the max its widget declares. */
export const $ids = createStore<{ id: number; max: number }[]>([]);

/** The value the canvas animates the selected animated image to: the timeline's, else its
 *  source's (null when the selection isn't one, and for source 0, which always runs the full
 *  sweep). */
export const $animValue = combine($selected, $sim, (sel, sim) => {
  const l = sel[0];
  const source = l?.kind === "image" && animOf(l) ? l.meta.source : 0;

  return source ? (sim.scrub?.value ?? idValue(source, sim, timeParts(sim))) : null;
});

// ---- events ----
export const crownTurned = createEvent<number>();
export const simPatched = createEvent<Partial<Sim>>();
/** The inspector's animation section went away: the selection left the animated image, the
 *  panel switched, or the phone's sheet closed. Its timeline lets go of the canvas then. */
export const animSectionClosed = createEvent();
export const overrideSet = createEvent<{ id: number; value: number | string }>();
/** A finger on the preview, for the widgets that answer one (types 4 and 5). */
export const watchPressed = createEvent<Point>();
export const watchReleased = createEvent();
/** A press that didn't turn into a drag; payload: when. */
export const watchTapped = createEvent<number>();

const answers = (doc: Doc | null, type: number) =>
  Boolean(doc?.screens.some((s) => hasProc(s.layers, type)));

// ---- business logic ----
// What the animated image (0x82, type 2) reads is the daylight %, so moving the clock or the sun
// times replays its sweep, as waking the screen does. Harmless for a face without one.
const MOVES_SUN = ["time", "sunrise", "sunset", "live"] as const;

sample({
  clock: crownTurned,
  source: { sim: $sim, counts: $crownCounts },
  fn: ({ sim, counts }, steps) => ({ crown: turnCrown(sim.crown, counts, steps) }),
  target: simPatched,
});
sample({
  clock: simPatched,
  source: $sim,
  fn: (sim, patch) => ({
    ...sim,
    ...(MOVES_SUN.some((k) => k in patch) ? { wakeAt: Date.now() } : {}),
    ...patch,
  }),
  target: $sim,
});
sample({
  clock: overrideSet,
  source: $sim,
  fn: (sim, { id, value }) => ({
    ...sim,
    wakeAt: Date.now(),
    overrides: { ...sim.overrides, [id]: value },
  }),
  target: $sim,
});
// the source list follows the document: a new layer can introduce a source, deleting one can
// retire it, so it is recomputed rather than patched at every edit site
sample({
  clock: $doc,
  filter: Boolean,
  fn: collectIdsDoc,
  target: $ids,
});
sample({
  clock: watchPressed,
  source: { doc: $doc, sim: $sim },
  filter: ({ doc }) => answers(doc, RINGS),
  fn: ({ sim }, touch) => ({ ...sim, touch }),
  target: $sim,
});
sample({
  clock: watchReleased,
  source: $sim,
  filter: (sim) => sim.touch !== null,
  fn: (sim) => ({ ...sim, touch: null }),
  target: $sim,
});
sample({
  clock: watchTapped,
  source: { doc: $doc, sim: $sim },
  filter: ({ doc }) => answers(doc, CLIPS),
  fn: ({ sim }, clipAt) => ({ ...sim, clip: nextClip(sim.clip), clipAt }),
  target: $sim,
});
// a watch switched to another face starts its clips over
sample({
  clock: docLoaded,
  source: $sim,
  filter: (sim) => sim.clipAt !== null || sim.touch !== null || sim.crown !== restingCrown,
  fn: (sim) => ({ ...sim, touch: null, crown: restingCrown, clip: 0, clipAt: null }),
  target: $sim,
});
// the timeline holds the canvas only while its section is on screen (or until another face loads)
sample({
  clock: [docLoaded, animSectionClosed],
  source: $sim,
  filter: (sim) => sim.scrub !== null,
  fn: (sim) => ({ ...sim, scrub: null }),
  target: $sim,
});
