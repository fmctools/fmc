// Watch 3 Pro widgets 5..7 made from scratch in the editor: the placeholder art fills the list the
// stub reads (CLIP_RANGES for the clips, proc-scene's indices for the panels and calories), and the
// layer goes through the file as the type it was made as.
import { expect, test, vi } from "vitest";
import { editorModel } from "$lib/modules/editor/model";
import { buildBin, parseBin } from "$lib/modules/editor/core/format";
import { procWidgets } from "$lib/modules/editor/core/format/compat";
import { framesOf, toLegacy, type Doc } from "$lib/modules/editor/core/document/doc";
import { CALORIES, CLIPS, PANELS, procOf } from "$lib/modules/editor/core/document/proc";
import { procArt } from "$lib/modules/editor/core/render/proc-art";
import { faceBin } from "./proc-face";

const doc = () => editorModel.$doc.getState() as Doc;
const last = () => doc().screens[0].layers.at(-1)!;

test.each([
  [CLIPS, 0, 159, [200, 200]],
  [PANELS, 0, 88, [40, 40]],
  [PANELS, 3, 13, [16, 18]],
  [CALORIES, 0, 10, [16, 24]],
])("type %i panel %i: %i images", (type, panel, n, [w, h]) => {
  const art = procArt(type, panel);

  expect(art).toHaveLength(n);
  expect([art[0].width, art[0].height]).toEqual([w, h]);
});

test.each([
  [CLIPS, 0, 159],
  [PANELS, 0, 88],
  [PANELS, 1, 13],
  [CALORIES, 0, 10],
])("adding type %i (panel %i) makes a widget the file keeps", async (type, panel, n) => {
  editorModel.loadRequested({ buf: faceBin([]), label: "blank" });
  await vi.waitFor(() => expect(editorModel.$loading.getState()).toBe(false));
  editorModel.procAdded({ type, panel });
  await vi.waitFor(() => expect(procOf(last())).toEqual({ type, panel }));
  expect(framesOf(last())).toHaveLength(n);
  expect(editorModel.$sel.getState()).toBe(last().id);

  const bin = buildBin(toLegacy(doc()));

  expect(procWidgets(bin)).toEqual([{ type, hasImages: true }]);
  editorModel.undo();
  expect(procOf(last())).toBeNull();
  expect(parseBin(bin).resources.length).toBeGreaterThan(n);
});
