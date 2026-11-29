// The Watch 3 Pro's procedural widgets as the document holds them: an image layer tagged 0x82
// whose 0x5c body (kept in `extra`) names the type. Types 0..3 are drawn like any image layer;
// 4..7 draw themselves (core/render/proc.ts).
import { TAG, hex, unhex } from "../format";
import type { Layer } from "./doc";

export const RINGS = 4;
export const CLIPS = 5;
export const PANELS = 6;
export const CALORIES = 7;

export interface Proc {
  type: number;
  /** Type 6's panel, 0x5c byte 0x14: 0 weather, 1 heart rate, 2 SpO2, 3 stress, 4 sleep. */
  panel: number;
}

/** What a type 6 panel reads, as the data source id the simulator knows it by. */
const PANEL_SOURCES = [0x5f, 0x1a, 0x1b, 0x8c, 0x46];

/** A layer that draws itself, or null. */
export function procOf(l: Layer): Proc | null {
  if (l.kind === "group" || l.kind === "raw" || l.tag !== 0x82) return null;
  const body = l.extra?.find((e) => e.tag === TAG.proc);

  if (!body) return null;
  const v = unhex(body.hex);
  const type = v[0] | (v[1] << 8);

  return type > 3 ? { type, panel: v[0x14] ?? 0 } : null;
}

/** The sources a widget reads without naming them in its meta. */
export function procSources(l: Layer): number[] {
  const p = procOf(l);

  if (p?.type === CALORIES) return [0x1c];
  return p?.type === PANELS && p.panel < PANEL_SOURCES.length ? [PANEL_SOURCES[p.panel]] : [];
}

/** Whether any layer of the list, groups included, is a procedural widget of this type. */
export const hasProc = (layers: readonly Layer[], type: number): boolean =>
  layers.some((l) => procOf(l)?.type === type || (l.kind === "group" && hasProc(l.children, type)));

/** The animated image widget (0x82, type 2): a Watch Pro 2 plays it, so it stays an image layer. */
export const ANIMATED = 2;
/** The fields end at byte 20; Sun Circle's body is 25 bytes, the rest zero padding. */
export const ANIM_BODY = 21;
/** Sun Circle's sun body, as found on a Watch Pro 2 that plays it: what a new layer starts from. */
export const ANIM_SEED = "0200d007efff000000000000550ac20ae90ee90e8800000000";

/** The type 2 body as a view. Fields the firmware reads but whose meaning isn't pinned down are
 *  kept raw (`rawA`..`rawE`, `flags`), named by offset, until tests on a watch settle them. */
export interface Anim {
  /** Offset 2: sweep duration, ms (inferred from the ~2 s seen on a watch). */
  duration: number;
  /** Offset 12: angle at value 0, in 0.1 degrees (the parser wraps it into +-3600). */
  start: number;
  /** Offset 14: angle at value 100, in 0.1 degrees. */
  end: number;
  /** Offsets 4, 6, 8, 10 (s16). From the firmware, not yet confirmed on a watch: 4 and 6 are
   *  the base x and y (y is not used while orbiting), 8 and 10 a second point with no visible
   *  effect in 1.0.0.73. */
  raw4: number;
  raw6: number;
  raw8: number;
  raw10: number;
  /** Offsets 16, 18 (s16). From the firmware, not yet confirmed on a watch: 16 is the orbit
   *  radius in pixels, 18 a pivot y used only without orbit. */
  raw16: number;
  raw18: number;
  /** Offset 20: flags. Bits 7 and 3 together (0x88) orbit; bit 0 repeats the sweep. */
  flags: number;
  /** Bytes from 21 on (4 zeros in Sun Circle), kept as found. */
  tail: readonly number[];
}

const s16 = (v: Uint8Array, o: number) => ((v[o] | (v[o + 1] << 8)) << 16) >> 16;
const u16 = (v: Uint8Array, o: number) => v[o] | (v[o + 1] << 8);

type Extra = { readonly tag: number; readonly hex: string };
const extraOf = (l: Layer): readonly Extra[] | undefined =>
  l.kind === "group" || l.kind === "raw" ? undefined : l.extra;
const animBody = (l: Layer) =>
  l.kind === "group" || l.kind === "raw" || l.tag !== 0x82
    ? undefined
    : extraOf(l)?.find((e) => e.tag === TAG.proc);

/** The body of a type 2 layer, or null for anything else. */
export function animOf(l: Layer): Anim | null {
  const body = animBody(l);

  if (!body) return null;
  const v = unhex(body.hex);

  if (v.length < ANIM_BODY || u16(v, 0) !== ANIMATED) return null;
  return {
    duration: u16(v, 2),
    raw4: s16(v, 4),
    raw6: s16(v, 6),
    raw8: s16(v, 8),
    raw10: s16(v, 10),
    start: s16(v, 12),
    end: s16(v, 14),
    raw16: s16(v, 16),
    raw18: s16(v, 18),
    flags: v[20],
    tail: [...v.subarray(ANIM_BODY)],
  };
}

/** The bytes of an Anim: `encodeAnim(animOf(l))` reproduces what was read. */
export function encodeAnim(a: Anim): Uint8Array {
  const v = new Uint8Array(ANIM_BODY + a.tail.length);
  const put = (o: number, n: number) => {
    v[o] = n & 0xff;
    v[o + 1] = (n >> 8) & 0xff;
  };

  put(0, ANIMATED);
  put(2, a.duration);
  put(4, a.raw4);
  put(6, a.raw6);
  put(8, a.raw8);
  put(10, a.raw10);
  put(12, a.start);
  put(14, a.end);
  put(16, a.raw16);
  put(18, a.raw18);
  v[20] = a.flags;
  a.tail.forEach((b, i) => (v[21 + i] = b));
  return v;
}

/** The layer's extras with the type 2 body rewritten, or undefined when it isn't one. */
export function withAnimBody(l: Layer, patch: Partial<Anim>): readonly Extra[] | undefined {
  const a = animOf(l);
  const body = animBody(l);

  if (!a || !body) return undefined;
  const next = hex(encodeAnim({ ...a, ...patch }));

  // unchanged bytes hand back the very same array, so a no-op edit can be told by reference
  return next === body.hex
    ? extraOf(l)
    : extraOf(l)!.map((e) => (e === body ? { ...e, hex: next } : e));
}

/** The animated images of a layer list, groups included, in tree order. */
export const animatedIn = (layers: readonly Layer[]): Layer[] =>
  layers.flatMap((l) => (l.kind === "group" ? animatedIn(l.children) : animOf(l) ? [l] : []));

/** Values the firmware report says it handles badly or not at all, for the panel to point out. The
 *  editor still lets them through: these are what is known, not what is proven safe. */
export type AnimIssue = "duration" | "flags" | "angle" | "radius";

export function animIssues(a: Anim): AnimIssue[] {
  const out: AnimIssue[] = [];
  const inRange = (t: number) => t / 10 > 180 && t / 10 <= 360;

  if (a.duration < 18) out.push("duration");
  if (a.flags !== 0x88 && a.flags !== 0x89) out.push("flags");
  if (!inRange(a.start) || !inRange(a.end)) out.push("angle");
  if (a.raw16 < 0 || a.raw16 > 8000 || Math.abs(a.raw4 + 2 * a.raw16) > 32767) out.push("radius");
  return out;
}

/** What the simple controls may produce. Tighter than what the firmware reads: the angle range is
 *  the one its position code acts on (180 < a <= 360, in tenths 1801..3600), and the duration
 *  stays well inside a u16 and above the 18 ms floor below which it does not animate. The raw
 *  fields can still go past these; the simple controls cannot. */
export const ANIM_LIMITS = {
  durationMin: 100,
  durationMax: 10_000,
  angleMin: 1801,
  angleMax: 3600,
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

/** A patch with its duration and angles forced into ANIM_LIMITS. */
export function safeAnim(patch: Partial<Anim>): Partial<Anim> {
  const out = { ...patch };
  const { durationMin, durationMax, angleMin, angleMax } = ANIM_LIMITS;

  if (out.duration !== undefined) out.duration = clamp(out.duration, durationMin, durationMax);
  if (out.start !== undefined) out.start = clamp(out.start, angleMin, angleMax);
  if (out.end !== undefined) out.end = clamp(out.end, angleMin, angleMax);
  return out;
}

/** Bit 0 of the flags repeats the sweep (read from the firmware; 0x89 is not yet tried on a watch). */
export const animLoops = (a: Anim) => (a.flags & 1) === 1;

/** True when the angle grows from value 0 to value 100: Sun Circle's sun (2645 -> 2754), the one
 *  that rises. False for its moon, which has the two angles swapped. */
export const animRises = (a: Anim) => a.start <= a.end;

/** Ready-made effects: whole geometries, every one a position the ported firmware math (anim.ts)
 *  reaches. `proven` marks the two that are Sun Circle's own bytes, which play on a Watch Pro 2;
 *  the others only change values the firmware reads (angles, radius, offset, duration) and are
 *  unproven until the watch tests are back. The arcs use a small radius: from 180 to 360 degrees
 *  the image goes round half a circle of that radius, bulging left by R, (0, R) -> (-R, 0) ->
 *  (0, -R) relative to where it is placed; Sun Circle's radius of 3817 makes the same path a
 *  nearly straight vertical slide. Near 180 degrees the path runs mostly sideways (the angle
 *  growing moves the image left), but it rides R px below where the layer is placed, so the "side"
 *  group is applied together with a layer shift that keeps the motion where it was.
 *  ponytail: grow this list from tests on a watch, not from the firmware reading alone. */
const geo = (R: number, start: number, end: number, duration = 2000, flags = 0x88) => ({
  duration,
  start,
  end,
  raw4: R === 3817 ? -17 : -R,
  raw6: 0,
  raw8: 0,
  raw10: 0,
  raw16: R,
  raw18: R,
  flags,
});

export const ANIM_PRESETS = [
  { id: "rise", group: "slide", proven: true, patch: geo(3817, 2645, 2754) },
  { id: "set", group: "slide", proven: true, patch: geo(3817, 2754, 2645) },
  { id: "riseSlow", group: "slide", proven: false, patch: geo(3817, 2645, 2754, 4000) },
  { id: "setSlow", group: "slide", proven: false, patch: geo(3817, 2754, 2645, 4000) },
  { id: "arcUp", group: "arc", proven: false, patch: geo(150, 1801, 3600) },
  { id: "arcDown", group: "arc", proven: false, patch: geo(150, 3600, 1801) },
  { id: "arcSmall", group: "arc", proven: false, patch: geo(80, 1801, 3600, 1500) },
  { id: "quarterUp", group: "arc", proven: false, patch: geo(200, 2700, 3600) },
  { id: "quarterDown", group: "arc", proven: false, patch: geo(200, 3600, 2700) },
  { id: "dropLong", group: "slide", proven: false, patch: geo(3817, 2600, 2800, 3000) },
  { id: "quickRise", group: "slide", proven: false, patch: geo(3817, 2645, 2754, 800) },
  { id: "quickSet", group: "slide", proven: false, patch: geo(3817, 2754, 2645, 800) },
  { id: "nudgeUp", group: "slide", proven: false, patch: geo(3817, 2680, 2720, 800) },
  { id: "nudgeDown", group: "slide", proven: false, patch: geo(3817, 2720, 2680, 800) },
  { id: "arcBig", group: "arc", proven: false, patch: geo(233, 1801, 3600, 2500) },
  { id: "arcBigBack", group: "arc", proven: false, patch: geo(233, 3600, 1801, 2500) },
  { id: "quarterTop", group: "arc", proven: false, patch: geo(200, 1801, 2700) },
  { id: "quarterTopBack", group: "arc", proven: false, patch: geo(200, 2700, 1801) },
  { id: "glideLeft", group: "side", proven: false, patch: geo(300, 1801, 2100, 1500) },
  { id: "glideRight", group: "side", proven: false, patch: geo(300, 2100, 1801, 1500) },
  { id: "glideLeftFar", group: "side", proven: false, patch: geo(600, 1801, 2000, 1800) },
  { id: "glideRightFar", group: "side", proven: false, patch: geo(600, 2000, 1801, 1800) },
  { id: "straightLeft", group: "side", proven: false, patch: geo(8000, 1801, 1822, 1500) },
  { id: "straightRight", group: "side", proven: false, patch: geo(8000, 1822, 1801, 1500) },
  { id: "loopRise", group: "repeat", proven: false, patch: geo(3817, 2645, 2754, 2000, 0x89) },
  { id: "loopSet", group: "repeat", proven: false, patch: geo(3817, 2754, 2645, 2000, 0x89) },
  { id: "loopArc", group: "repeat", proven: false, patch: geo(150, 1801, 3600, 3000, 0x89) },
  { id: "pulse", group: "repeat", proven: false, patch: geo(3817, 2680, 2720, 600, 0x89) },
] as const satisfies readonly {
  id: string;
  group: "slide" | "arc" | "side" | "repeat";
  proven: boolean;
  patch: Partial<Anim>;
}[];

export type AnimPresetId = (typeof ANIM_PRESETS)[number]["id"];

/** The preset an animation currently matches on every field a preset sets, if any. */
export const presetOf = (a: Anim): AnimPresetId | null =>
  ANIM_PRESETS.find((p) =>
    (Object.keys(p.patch) as (keyof typeof p.patch)[]).every((k) => p.patch[k] === a[k]),
  )?.id ?? null;

/** Sun Circle's sun, field by field: `encodeAnim(STOCK_ANIM)` is ANIM_SEED. What "reset" goes back to. */
export const STOCK_ANIM: Anim = {
  duration: 2000,
  raw4: -17,
  raw6: 0,
  raw8: 0,
  raw10: 0,
  start: 2645,
  end: 2754,
  raw16: 3817,
  raw18: 3817,
  flags: 0x88,
  tail: [0, 0, 0, 0],
};
