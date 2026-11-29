// The animated image widget (0x82, type 2): Sun Circle's 0x5c body decodes to a typed view and
// encodes back to the same bytes; an edit touches only the field it names.
import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseBin, buildBin, hex } from "../src/lib/modules/editor/core/format";
import {
  fromLegacy,
  toLegacy,
  type Layer,
  type Doc,
} from "../src/lib/modules/editor/core/document/doc";
import {
  animatedIn,
  animIssues,
  animOf,
  encodeAnim,
  procOf,
} from "../src/lib/modules/editor/core/document/proc";
import { withAnim, withAnimPreset } from "../src/lib/modules/editor/core/document/edits";
import {
  animEndMs,
  animPlace,
  FRAME_MS,
  orbitAt,
} from "../src/lib/modules/editor/core/render/anim";
import { newAnimated } from "../src/lib/modules/editor/core/document/factory";

const SUN = "0200d007efff000000000000550ac20ae90ee90e8800000000";
const FILE = "tests/__fixtures__/Pro2__Sun_Circle_AOD.bin";

const walk = (ls: readonly Layer[], f: (l: Layer) => void) =>
  ls.forEach((l) => {
    f(l);
    if (l.kind === "group") walk(l.children, f);
  });
const anims = (doc: Doc) => {
  const out: Layer[] = [];

  doc.screens.forEach((s) => walk(s.layers, (l) => animOf(l) && out.push(l)));
  return out;
};
const bodyOf = (l: Layer) =>
  l.kind === "group" || l.kind === "raw" ? "" : (l.extra?.find((e) => e.tag === 0x5c)?.hex ?? "");

test("Sun Circle's sun and moon decode as type 2 and are not procedural", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const found = anims(doc);

  expect(found.length).toBe(2);
  expect(found.map(bodyOf)).toContain(SUN);
  expect(found.every((l) => procOf(l) === null)).toBe(true);
  expect(animOf(found.find((l) => bodyOf(l) === SUN)!)).toMatchObject({
    duration: 2000,
    raw4: -17,
    start: 2645,
    end: 2754,
    raw16: 3817,
    raw18: 3817,
    flags: 0x88,
  });
});

test("encodeAnim reproduces the stock body", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));

  for (const l of anims(doc)) expect(hex(encodeAnim(animOf(l)!))).toBe(bodyOf(l));
});

test("withAnim changes one field and the file still builds", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const sun = anims(doc).find((l) => bodyOf(l) === SUN)!;
  const next = withAnim(doc, sun.id, { duration: 4000 });
  const after = anims(next).find((l) => l.id === sun.id)!;

  expect(bodyOf(after)).toBe("0200a00f" + SUN.slice(8));
  expect(withAnim(doc, sun.id, {})).toBe(doc);
  expect(hex(buildBin(toLegacy(next)))).not.toBe(hex(buildBin(toLegacy(doc))));
});

test("newAnimated matches the stock layer it is seeded from", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const sun = anims(doc).find((l) => bodyOf(l) === SUN)!;
  const made = newAnimated(["a" as never]);
  const strip = (l: Layer) => {
    const { id: _id, conditions: _c, ...rest } = l as Layer & { frames?: unknown };

    delete rest.frames;
    return rest;
  };

  expect(strip(made)).toEqual(strip(sun));
  expect(animOf(made)).not.toBeNull();
  expect(procOf(made)).toBeNull();
});

test("animatedIn lists the animated images of a screen", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));

  expect(doc.screens.map((s) => animatedIn(s.layers).length)).toContain(2);
});

// The firmware's own output (its angle -> position function at 0x1004BAE0, run in an emulator),
// every row compared exactly: no tolerance. R = off16, off4 as named in the file.
const rows = (file: string) =>
  readFileSync(`tests/__fixtures__/${file}`, "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => l.split(",").map(Number) as [number, number, number]);

test.each([
  ["type2_pos_R3817_off4m17_step1.csv", 3817, -17, 1800],
  ["type2_pos_R1900_off40_step10.csv", 1900, 0, 181],
])("orbitAt matches the firmware for every angle in %s", (file, R, off4, count) => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = { ...animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!, raw16: R, raw4: off4 };
  const all = rows(file);

  expect(all.length).toBe(count);
  const wrong = all.filter(([t, x, y]) => {
    const p = orbitAt(a, t);

    return !p || p.dx !== x || p.dy !== y;
  });

  expect(wrong).toEqual([]);
});

test("orbitAt ignores the angles the firmware ignores", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!;

  for (const t of [1800, 1000, 0, -500, 3601]) expect(orbitAt(a, t)).toBeNull();
  expect(orbitAt(a, 2700)).toEqual({ dx: a.raw4, dy: 0 });
  expect(orbitAt(a, 3600)).toEqual({ dx: a.raw4 + a.raw16, dy: -a.raw16 });
});

test("animPlace gives Sun Circle's firmware positions at values 0, 50 and 100", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!;

  expect(animPlace(a, 0, Infinity)).toEqual({ dx: 1, dy: 368 });
  expect(animPlace(a, 50, Infinity)).toEqual({ dx: -16, dy: 9 });
  expect(animPlace(a, 100, Infinity)).toEqual({ dx: 0, dy: -359 });
  // 100 and anything past 99 is the full range; a layer with no source is too
  expect(animPlace(a, 150, Infinity)).toEqual(animPlace(a, 100, Infinity));
  expect(animPlace(a, null, Infinity)).toEqual(animPlace(a, 100, Infinity));
});

test("the timeline's end (animEndMs) is where the motion rests, its duration is not", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!;

  expect(animPlace(a, 100, animEndMs(a))).toEqual(animPlace(a, 100, Infinity));
  expect(animPlace(a, 100, a.duration)).not.toEqual(animPlace(a, 100, Infinity));
});

// The firmware's timer callback (0x100DF2EC) run in an emulator on Sun Circle's body, duration 2000:
// per callback number, the step counter k and the (x, y) it set. The first 12 callbacks set
// nothing. One callback is one FRAME_MS here, so callback c is read at c * FRAME_MS + 1 ms.
test.each([
  ["type2_sweep_suncircle_v100.csv", 100],
  ["type2_sweep_suncircle_v50.csv", 50],
])("animPlace reproduces the firmware's sweep, step by step, in %s", (file, value) => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!;
  const lines = readFileSync(`tests/__fixtures__/${file}`, "utf8").trim().split("\n").slice(1);
  const wrong: string[] = [];

  expect(lines.length).toBe(125);
  for (const line of lines) {
    const [c, , x, y] = line.split(",");
    const got = animPlace(a, value, Number(c) * FRAME_MS + 1);
    // before the 13th callback nothing is set: the image sits where it was created
    const want = x === "" ? animPlace(a, value, 0) : { dx: Number(x), dy: Number(y) };

    if (got.dx !== want.dx || got.dy !== want.dy) {
      wrong.push(`${c}: got ${got.dx},${got.dy} want ${want.dx},${want.dy}`);
    }
  }
  expect(wrong).toEqual([]);
});

test("animPlace: the wake sweep starts at the start angle, runs linearly and ends at the value", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!;
  const end = animPlace(a, 50, Infinity);

  // the first ticks (the firmware waits 12) sit at the start angle, i.e. value 0
  expect(animPlace(a, 50, 0)).toEqual(animPlace(a, 0, Infinity));
  // later it is between the two, and after the sweep it is at the end
  const mid = animPlace(a, 50, 600);

  expect(mid.dy).toBeLessThan(animPlace(a, 0, Infinity).dy);
  expect(mid.dy).toBeGreaterThan(end.dy - 1);
  expect(animPlace(a, 50, 5000)).toEqual(end);
});

test("animPlace: without the orbit flags, or with an angle the watch ignores, the image stays at off4/off6", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!;

  expect(animPlace({ ...a, flags: 0 }, 50, Infinity)).toEqual({ dx: a.raw4, dy: a.raw6 });
  expect(animPlace({ ...a, start: 900, end: 1000 }, 50, Infinity)).toEqual({
    dx: a.raw4,
    dy: a.raw6,
  });
});

test("animIssues is quiet for Sun Circle and names what the firmware report warns about", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!;

  expect(animIssues(a)).toEqual([]);
  expect(animIssues({ ...a, duration: 10 })).toContain("duration");
  expect(animIssues({ ...a, flags: 0x41 })).toContain("flags");
  expect(animIssues({ ...a, start: 900 })).toContain("angle");
  expect(animIssues({ ...a, raw16: 30000 })).toContain("radius");
});

// ---- the simple controls and the guarantee behind them ----
import {
  ANIM_LIMITS,
  ANIM_PRESETS,
  ANIM_SEED,
  STOCK_ANIM,
  presetOf,
  safeAnim,
  animLoops,
  animRises,
} from "../src/lib/modules/editor/core/document/proc";
import { assertWatchCompat, procWidgets } from "../src/lib/modules/editor/core/format/compat";

const MOON = "0200d007efff000000000000c20a550ae90ee90e8800000000";

test("STOCK_ANIM is Sun Circle's sun, byte for byte", () => {
  expect(hex(encodeAnim(STOCK_ANIM))).toBe(ANIM_SEED);
});

test("the proven presets are the stock sun and moon bytes; none raises a warning", () => {
  const sun = { ...STOCK_ANIM, ...ANIM_PRESETS.find((p) => p.id === "rise")!.patch };
  const moon = { ...STOCK_ANIM, ...ANIM_PRESETS.find((p) => p.id === "set")!.patch };

  expect(hex(encodeAnim(sun))).toBe(SUN);
  expect(hex(encodeAnim(moon))).toBe(MOON);
  expect(ANIM_PRESETS.filter((p) => p.proven).map((p) => p.id)).toEqual(["rise", "set"]);
  for (const p of ANIM_PRESETS) {
    expect(animIssues({ ...STOCK_ANIM, ...p.patch })).toEqual([]);
    expect(presetOf({ ...STOCK_ANIM, ...p.patch })).toBe(p.id);
  }
  expect(animRises(sun)).toBe(true);
  expect(animRises(moon)).toBe(false);
  expect(animLoops(STOCK_ANIM)).toBe(false);
  expect(animLoops({ ...STOCK_ANIM, flags: 0x89 })).toBe(true);
});

test("safeAnim keeps duration and angles inside what the firmware acts on", () => {
  expect(safeAnim({ duration: 5, start: -50, end: 99999 })).toEqual({
    duration: ANIM_LIMITS.durationMin,
    start: ANIM_LIMITS.angleMin,
    end: ANIM_LIMITS.angleMax,
  });
  expect(safeAnim({ duration: 70000 }).duration).toBe(ANIM_LIMITS.durationMax);
  expect(safeAnim({ raw4: 12345 })).toEqual({ raw4: 12345 });
  for (const v of [-40000, -1, 0, 1800, 1801, 2700, 3600, 3601, 40000]) {
    const s = safeAnim({ start: v, end: v, duration: v });

    expect(animIssues({ ...STOCK_ANIM, ...s })).toEqual([]);
  }
});

test("no animation edit can change the widget type, whatever the values", async () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const ids = anims(doc).map((l) => l.id);
  // a small deterministic generator, so a failure reproduces
  let seed = 12345;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n) - (n >> 1);

  for (let i = 0; i < 200; i++) {
    let next = doc;
    const patch = {
      duration: rnd(131072),
      raw4: rnd(65536),
      raw6: rnd(65536),
      raw8: rnd(65536),
      raw10: rnd(65536),
      start: rnd(65536),
      end: rnd(65536),
      raw16: rnd(65536),
      raw18: rnd(65536),
      flags: rnd(512),
    };

    for (const id of ids) next = withAnim(next, id, patch);
    const bin = buildBin(toLegacy(next));

    // the firmware's own reading of the file: every widget is type 2, which its table holds
    expect(procWidgets(bin).map((w) => w.type)).toEqual(ids.map(() => 2));
    // and the install gate, as flashFx runs it, lets it through
    await assertWatchCompat(bin, "watch_pro_2", async () => null);
    for (const l of anims(next)) expect(encodeAnim(animOf(l)!).length).toBeGreaterThanOrEqual(21);
  }
});

import { animPath, keepCentre } from "../src/lib/modules/editor/core/render/anim";

test("every preset is a valid, orbiting, type 2 body whose path the firmware math can draw", async () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const ids = anims(doc).map((l) => l.id);

  for (const p of ANIM_PRESETS) {
    const a = { ...STOCK_ANIM, ...p.patch };

    expect(animIssues(a)).toEqual([]);
    expect([0x88, 0x89]).toContain(a.flags);
    // the repeat group, and only it, sets the loop bit
    expect(animLoops(a)).toBe(p.group === "repeat");
    expect(animPath(a).length).toBe(49);
    // the install gate lets a face with that preset through, on every animated layer
    let next = doc;

    for (const id of ids) next = withAnim(next, id, safeAnim(p.patch));
    await assertWatchCompat(buildBin(toLegacy(next)), "watch_pro_2", async () => null);
    expect(anims(next).map((l) => presetOf(animOf(l)!))).toEqual(ids.map(() => p.id));
  }
});

test("the stock slide and the arcs land where the firmware's formulas put them", () => {
  const at = (id: string) =>
    animPath({ ...STOCK_ANIM, ...ANIM_PRESETS.find((p) => p.id === id)!.patch });
  const rise = at("rise");

  // the firmware's own output for Sun Circle (2645 -> (1, 368), 2754 -> (0, -359))
  expect(rise[0]).toEqual({ dx: 1, dy: 368 });
  expect(rise.at(-1)).toEqual({ dx: 0, dy: -359 });

  const arc = at("arcUp");

  // 180.1 deg is the start of the half circle (150 cos 0.1deg = 149.99, truncated to 149), 270 its
  // middle, 360 its end
  expect(arc[0]).toEqual({ dx: 0, dy: 149 });
  expect(arc[24]).toEqual({ dx: -150, dy: 0 });
  expect(arc.at(-1)).toEqual({ dx: 0, dy: -150 });
  expect(at("arcDown")[0]).toEqual({ dx: 0, dy: -150 });
  expect(at("quarterUp")[0]).toEqual({ dx: -200, dy: 0 });
  expect(at("quarterUp").at(-1)).toEqual({ dx: 0, dy: -200 });
});

test("side glides move sideways, and the layer shift round-trips exactly", () => {
  const to = (id: string) => ({ ...STOCK_ANIM, ...ANIM_PRESETS.find((p) => p.id === id)!.patch });
  const left = animPath(to("glideLeft"));
  const right = animPath(to("glideRight"));
  const far = animPath(to("glideLeftFar"));
  const span = (pts: { dx: number; dy: number }[], k: "dx" | "dy") =>
    Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));

  // the angle growing from 180 moves the image left, the reverse moves it right
  expect(left[0].dx).toBeGreaterThan(left.at(-1)!.dx);
  expect(right[0].dx).toBeLessThan(right.at(-1)!.dx);
  expect(span(left, "dx")).toBeGreaterThan(130);
  // flat enough to read as sideways, and the long one flatter still
  expect(span(left, "dy")).toBeLessThan(span(left, "dx") / 3);
  expect(span(far, "dy") / span(far, "dx")).toBeLessThan(span(left, "dy") / span(left, "dx"));

  // moving the layer by the shift puts the motion's middle back where it was, there and back
  for (const a of ANIM_PRESETS)
    for (const b of ANIM_PRESETS) {
      const ab = keepCentre(to(a.id), to(b.id));
      const ba = keepCentre(to(b.id), to(a.id));

      expect(ab.dx + ba.dx).toBe(0);
      expect(ab.dy + ba.dy).toBe(0);
    }
  // the two proven presets are the same motion reversed: no shift, so Sun Circle's layers stay put
  expect(keepCentre(to("rise"), to("set"))).toEqual({ dx: 0, dy: 0 });
});

test("the straight slides are nearly flat, and flatter than the glides", () => {
  const to = (id: string) => ({ ...STOCK_ANIM, ...ANIM_PRESETS.find((p) => p.id === id)!.patch });
  const span = (pts: { dx: number; dy: number }[], k: "dx" | "dy") =>
    Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
  const left = animPath(to("straightLeft"));
  const right = animPath(to("straightRight"));

  // right to left, then the reverse
  expect(left[0].dx).toBeGreaterThan(left.at(-1)!.dx);
  expect(right[0].dx).toBeLessThan(right.at(-1)!.dx);
  expect(span(left, "dx")).toBeGreaterThan(250);
  // a drop of a few pixels over the whole slide: as straight as a circle of radius 8000 gets
  expect(span(left, "dy")).toBeLessThanOrEqual(6);
  expect(span(left, "dy") / span(left, "dx")).toBeLessThan(
    span(animPath(to("glideLeftFar")), "dy") / span(animPath(to("glideLeftFar")), "dx"),
  );
});

test("withAnimPreset moves the layer to keep the motion centred, and back again", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const sun = anims(doc).find((l) => bodyOf(l) === SUN)!;
  const place = (d: Doc) => {
    const l = anims(d).find((x) => x.id === sun.id) as unknown as { x: number; y: number };

    return { x: l.x, y: l.y };
  };
  const glide = ANIM_PRESETS.find((p) => p.id === "glideLeft")!.patch;
  const rise = ANIM_PRESETS.find((p) => p.id === "rise")!.patch;
  const there = withAnimPreset(doc, sun.id, glide);

  // a sideways glide rides about R px off the layer, so the layer moves to compensate
  expect(place(there)).not.toEqual(place(doc));
  expect(Math.abs(place(there).y - place(doc).y)).toBeGreaterThan(200);
  // back to the stock motion: same bytes as the stock sun, and the layer is where it started
  const back = withAnimPreset(there, sun.id, rise);

  expect(place(back)).toEqual(place(doc));
  expect(bodyOf(anims(back).find((l) => l.id === sun.id)!)).toBe(SUN);
  // Rise and Set never move Sun Circle's layers
  expect(
    place(withAnimPreset(doc, sun.id, ANIM_PRESETS.find((p) => p.id === "set")!.patch)),
  ).toEqual(place(doc));
  // an effect that changes nothing hands back the same document (so it keeps its undo step)
  expect(withAnimPreset(doc, sun.id, rise)).toBe(doc);
});
