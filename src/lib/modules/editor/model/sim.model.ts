// The simulator: the fake watch state the canvas renders against (time, steps, accent colour)
// plus the list of data sources the current document actually reads, which is what the panel
// offers to override.
import { combine, createEvent, createStore, sample } from "effector";
import { collectIdsDoc, defaultSim, idValue, timeParts, type Sim } from "../core/document/sources";
import { CLIPS, animatedIn, hasProc, RINGS } from "../core/document/proc";
import { $screen, $selected } from "./selection.model";
import { nextClip } from "../core/render/proc-scene";
import type { Point } from "../core/render/canvas";
import type { Doc } from "../core/document/doc";
import { $doc, docLoaded } from "./doc.model";
import { rightPanelSet } from "./ui.model";

// ---- stores ----
export const $sim = createStore<Sim>(defaultSim());
/** Every data source appearing in the document, with the max its widget declares. */
export const $ids = createStore<{ id: number; max: number }[]>([]);

/** The Animation tab's layers: every animated image on the screen being edited. */
export const $animLayers = combine($doc, $screen, (doc, screen) =>
  animatedIn(doc?.screens.find((s) => s.kind === screen)?.layers ?? []),
);
/** The one the tab edits: the selected layer if it is animated, else the first. */
export const $animCurrent = combine(
  $animLayers,
  $selected,
  (layers, sel) => layers.find((l) => l.id === sel[0]?.id) ?? layers[0] ?? null,
);
/** The value the canvas animates the current layer to: the timeline's, else its source's
 *  (null for source 0, which always runs the full sweep). */
export const $animValue = combine($animCurrent, $sim, (l, sim) => {
  const source = l?.kind === "image" ? l.meta.source : 0;

  return source ? (sim.scrub?.value ?? idValue(source, sim, timeParts(sim))) : null;
});

// ---- events ----
export const simPatched = createEvent<Partial<Sim>>();
/** The Animation tab went away (the phone's sheet closes without touching rightPanelSet). */
export const animPanelClosed = createEvent();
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
  filter: (sim) => sim.clipAt !== null || sim.touch !== null,
  fn: (sim) => ({ ...sim, touch: null, clip: 0, clipAt: null }),
  target: $sim,
});
// the timeline holds the canvas only while its tab is open (or until another face loads)
sample({
  clock: [rightPanelSet, docLoaded, animPanelClosed],
  source: $sim,
  filter: (sim, clock) => sim.scrub !== null && clock !== "anim",
  fn: (sim) => ({ ...sim, scrub: null }),
  target: $sim,
});
