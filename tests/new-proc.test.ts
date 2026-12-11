// A touch-rings widget made from scratch: the bytes of the one real face that has it (Rainbow
// Lollipop), through the install's own gate, and the editor's note and Pro 2 export for it.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  buildBin,
  parseBin,
  unhex,
  type FaceNode,
  type Resource,
} from "$lib/modules/editor/core/format";
import {
  assertWatchCompat,
  PRO2_FACES_STUB,
  procWidgets,
} from "$lib/modules/editor/core/format/compat";
import { fromLegacy, newImageId, toLegacy, type Doc } from "$lib/modules/editor/core/document/doc";
import { blankDoc, newProc, newRings } from "$lib/modules/editor/core/document/factory";
import { CALORIES, CLIPS, PANELS, procOf, RINGS } from "$lib/modules/editor/core/document/proc";
import { CLIP_SIZE } from "$lib/modules/editor/core/render/proc-art";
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
    expect(watchSupport(withRings())).toBe("pro2Drops");
    expect(pro2Problem(withRings())).toBeNull();
  });

  test.each([5, 6, 7])("type %i: a Pro 2 needs the stub, and the export goes", (type) => {
    const doc = fromLegacy(parseBin(faceBin([procNode({ type, images: [0] })], squares(1)))).doc;

    expect(watchSupport(doc)).toBe("pro3Only");
    expect(pro2Problem(doc)).toBeNull();
  });
});

// Types 5..7: the vendor faces aren't in the repo (nor in CI), so their layout is checked only
// where the owner keeps them; the bodies are constants in factory.ts.
describe("types 5..7 made from scratch", () => {
  const FACES = `${process.env.HOME}/Downloads/wp3-faces-for-wp2/wp3-original/`;
  const LISTS = { [CLIPS]: 159, [PANELS]: 88, [CALORIES]: 10 } as Record<number, number>;
  const made = (type: number, panel: number) => {
    const n = type === PANELS && panel ? 13 : LISTS[type];
    const doc = blankDoc("Proc", res(2, 2), res(SCREEN, SCREEN));
    const images = new Map(doc.images);
    const ids = squares(n).map((r) => {
      const id = newImageId();

      images.set(id, { id, cf: r.cf, w: r.w, h: r.h, data: r.data });
      return id;
    });
    const [main] = doc.screens;
    const layer = newProc(type, ids, panel, type === CLIPS ? CLIP_SIZE : undefined);

    return buildBin(
      toLegacy({ ...doc, images, screens: [{ ...main, layers: [...main.layers, layer] }] }),
    );
  };
  const cases: [type: number, panel: number, file: string][] = [
    [CLIPS, 0, "stock-briqbot.bin"],
    ...[0, 1, 2, 3, 4].map((p): [number, number, string] => [
      PANELS,
      p,
      "stock-datapulse_BOOTLOOP.bin",
    ]),
    [CALORIES, 0, "stock-luminous-beam_BOOTLOOP.bin"],
  ];

  test.each(cases)("type %i panel %i opens again as itself", (type, panel) => {
    const bin = made(type, panel);

    expect(procWidgets(bin)).toEqual([{ type, hasImages: true }]);
    expect(fromLegacy(parseBin(bin)).doc.screens[0].layers.map(procOf).filter(Boolean)).toEqual([
      { type, panel },
    ]);
  });

  test.skipIf(!existsSync(FACES)).each(cases)(
    "type %i panel %i is laid out as in %s",
    (type, panel, file) => {
      const ours = proc(parseBin(made(type, panel)).screens)[0];
      const stock = proc(parseBin(new Uint8Array(readFileSync(FACES + file))).screens).find(
        (n) => unhex(n.subs![1].hex!)[0x14] === panel,
      )!;
      const shape = (n: FaceNode) => {
        const [st, body] = n.subs!;

        return { body: body.hex, refType: st.refType, count: st.images?.length, at: [st.x, st.y] };
      };
      // Briqbot's frames are full-screen at 0,0; a new clip's are smaller, so it sits centred
      // (the stub draws a frame at the widget's corner: seen in the emulator)
      const at = type === CLIPS ? (SCREEN - CLIP_SIZE) / 2 : 0;

      expect(shape(ours)).toEqual({ ...shape(stock), at: [at, at] });
      if (type !== CLIPS) expect(ours.subs![0].meta).toBe(stock.subs![0].meta);
    },
  );
});
