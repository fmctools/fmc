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
  animOf,
  encodeAnim,
  procOf,
} from "../src/lib/modules/editor/core/document/proc";
import { withAnim } from "../src/lib/modules/editor/core/document/edits";
import { animPlace } from "../src/lib/modules/editor/core/render/anim";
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

test("animPlace: the disc rises from below at 0, is centred at 50 and leaves at the top at 100", () => {
  const { doc } = fromLegacy(parseBin(readFileSync(FILE)));
  const a = animOf(anims(doc).find((l) => bodyOf(l) === SUN)!)!;
  const lo = animPlace(a, 0, Infinity);
  const mid = animPlace(a, 50, Infinity);
  const hi = animPlace(a, 100, Infinity);

  expect(lo.dy).toBeGreaterThan(300);
  expect(Math.abs(mid.dy)).toBeLessThan(5);
  expect(hi.dy).toBeLessThan(-300);
  expect(Math.abs(lo.dx)).toBeLessThan(25);
  // the sweep starts a screen further down than where it comes to rest
  expect(animPlace(a, 50, 0).dy - mid.dy).toBe(466);
});
