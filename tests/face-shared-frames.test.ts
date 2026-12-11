// Ref 0x01 names every frame by its own offset, so a clip that holds a pose repeats one image
// instead of copying it. Saving such a face in the editor wrote 20 frames out as 159 (0.6 MB
// became 3.9 MB); now each image is written once and the run points at it as often as it shows.
import { expect, test } from "vitest";
import { buildBin, parseBin, type FaceNode } from "$lib/modules/editor/core/format";
import { fromLegacy, toLegacy } from "$lib/modules/editor/core/document/doc";
import { faceBin, imageNode, squares } from "./proc-face";

const shared = (images: number[], refType: number): FaceNode => {
  const n = imageNode(images);

  n.subs![0].refType = refType;
  return n;
};
const roundTrip = (bin: Uint8Array) => buildBin(toLegacy(fromLegacy(parseBin(bin)).doc));
const frames = (bin: Uint8Array) => {
  const f = parseBin(bin);

  return f.screens[0].subs!.flatMap((n) =>
    (n.subs ?? []).flatMap((s) => (s.images ?? []).map((i) => Array.from(f.resources[i].data))),
  );
};

test("a ref 0x01 run that repeats frames keeps one copy of each", () => {
  const bin = faceBin([shared([0, 1, 0, 1, 0, 0], 0x01)], squares(2));
  const out = roundTrip(bin);

  // the two frames and the thumbnail
  expect(parseBin(out).resources).toHaveLength(3);
  expect(frames(out)).toEqual(frames(bin));
  expect(out.length).toBe(bin.length);
});

test("a 0x61 run that shares its frames with a 0x01 one is still laid out in order", () => {
  const bin = faceBin([shared([1, 0, 1], 0x01), imageNode([0, 1])], squares(2));
  const out = roundTrip(bin);

  expect(frames(out)).toEqual(frames(bin));
  expect(() => parseBin(out)).not.toThrow();
});
