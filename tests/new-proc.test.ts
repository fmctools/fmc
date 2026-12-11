// A touch-rings widget made from scratch: the bytes of the one real face that has it (Rainbow
// Lollipop), through the install's own gate, and the editor's note and Pro 2 export for it.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { buildBin, parseBin, type FaceNode, type Resource } from "$lib/modules/editor/core/format";
import {
  assertWatchCompat,
  PRO2_FACES_STUB,
  procWidgets,
} from "$lib/modules/editor/core/format/compat";
import { fromLegacy, toLegacy, type Doc } from "$lib/modules/editor/core/document/doc";
import { blankDoc, newRings } from "$lib/modules/editor/core/document/factory";
import { procOf, RINGS } from "$lib/modules/editor/core/document/proc";
import { watchSupport } from "$lib/modules/editor/core/document/support";
import { pro2Problem } from "$lib/modules/editor/core/document/pro2";
import { SCREEN } from "$lib/modules/editor/core/render/screen";
import { faceBin, procNode, squares } from "./proc-face";

const res = (w: number, h: number): Resource => ({ cf: 4, w, h, data: new Uint8Array(w * h * 2) });

function withRings(): Doc {
  const doc = blankDoc("Rings", res(2, 2), res(SCREEN, SCREEN));
  const [main] = doc.screens;

  return { ...doc, screens: [{ ...main, layers: [...main.layers, newRings()] }] };
}

const proc = (screens: FaceNode[]) => {
  const out: FaceNode[] = [];
  const walk = (n: FaceNode) => (n.tag === 0x82 ? out.push(n) : n.subs?.forEach(walk));

  screens.forEach(walk);
  return out;
};

const bin = buildBin(toLegacy(withRings()));
const stub = (n: number | null) => async () => n;

test("the new layer is a type 4 to the editor", () => {
  expect(procOf(newRings())).toEqual({ type: RINGS, panel: 0 });
});

test("it is written as Rainbow Lollipop's widget, byte for byte", () => {
  const stock = parseBin(
    new Uint8Array(readFileSync("tests/__fixtures__/Pro3__Rainbow_Lollipop.bin")),
  );

  expect(proc(parseBin(bin).screens)).toEqual(proc(stock.screens));
  expect(procWidgets(bin)).toEqual([{ type: 4, hasImages: false }]);
});

test("and opens again as a type 4", () => {
  const layers = fromLegacy(parseBin(bin)).doc.screens[0].layers;

  expect(layers.map(procOf).filter(Boolean)).toEqual([{ type: RINGS, panel: 0 }]);
});

describe("the install", () => {
  // no images: stock drops it in the parser, so no stub is needed or asked for
  test.each([null, 11, 12])("lets it onto a Watch Pro 2 with stub %s", async (n) => {
    const ask = stub(n);
    let asked = false;

    await expect(
      assertWatchCompat(bin, "watch_pro_2", async () => ((asked = true), ask())),
    ).resolves.toBeUndefined();
    expect(asked).toBe(false);
  });

  test("and onto a Watch 3 Pro", async () => {
    await expect(assertWatchCompat(bin, "watch_3_pro", stub(null))).resolves.toBeUndefined();
  });

  // what a stub must draw: a type 4 with images, or 5..7
  test.each([4, 5, 6, 7])("type %i with images needs stub 12 on a Pro 2", async (type) => {
    const face = faceBin([procNode({ type, images: [0] })], squares(1));

    await expect(assertWatchCompat(face, "watch_pro_2", stub(12))).resolves.toBeUndefined();
    await expect(assertWatchCompat(face, "watch_pro_2", stub(11))).rejects.toThrow(/restart/);
  });
});

describe("the note and the export", () => {
  test("the rings: a Pro 2 draws them from the stub", () => {
    expect(PRO2_FACES_STUB).toBe(12);
    expect(watchSupport(withRings())).toBe("pro2StubDraws");
    expect(pro2Problem(withRings())).toBeNull();
  });

  test.each([5, 6, 7])("type %i: a Pro 2 needs the stub, and the export goes", (type) => {
    const doc = fromLegacy(parseBin(faceBin([procNode({ type, images: [0] })], squares(1)))).doc;

    expect(watchSupport(doc)).toBe("pro2Stub");
    expect(pro2Problem(doc)).toBeNull();
  });
});
