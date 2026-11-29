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
import { withAnim } from "../src/lib/modules/editor/core/document/edits";
import { animPlace, FRAME_MS, orbitAt } from "../src/lib/modules/editor/core/render/anim";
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
