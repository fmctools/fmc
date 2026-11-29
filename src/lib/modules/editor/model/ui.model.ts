// Editor chrome: which right-hand tab is open, and the last error to show. Nothing here knows
// about the document — the panels that do import these stores and drive them with events.
import { createEvent, createStore, sample } from "effector";

// ---- stores ----
/** The Animation tab is for development builds only, for now: the effects move the layer, and an
 *  object that is moved afterwards does not play as the preview shows it. Production builds
 *  leave the tab out, and `rightPanelSet` refuses it there too.
 *  ponytail: turn it on again (drop this flag) once a watch agrees with the preview. */
export const ANIMATION_TAB: boolean = import.meta.env.DEV;

/** Right-side panel tab. Driven by the `select` event rather than derived from the selection:
 *  the selection store also changes when a simulator tweak re-selects the same layer, and
 *  deriving would flip the tab back to Properties on every input. */
export const $rightPanel = createStore<"props" | "anim" | "sim">("props");
export const $err = createStore("");
/** Keep a resize proportional. One flag for both ways in: the props panel's link toggle and a
 *  corner drag on the canvas (shift inverts it there, as everywhere else). */
export const $lockAspect = createStore(true);

// ---- events ----
export const rightPanelSet = createEvent<"props" | "anim" | "sim">();
export const errored = createEvent<string>();
export const lockAspectToggled = createEvent();

// ---- business logic ----
sample({
  clock: rightPanelSet,
  filter: (tab) => tab !== "anim" || ANIMATION_TAB,
  target: $rightPanel,
});
sample({
  clock: errored,
  target: $err,
});
sample({
  clock: lockAspectToggled,
  source: $lockAspect,
  fn: (on) => !on,
  target: $lockAspect,
});

export const watchFrameToggled = createEvent();
export const $showWatchFrame = createStore(true).on(watchFrameToggled, (shown) => !shown);
