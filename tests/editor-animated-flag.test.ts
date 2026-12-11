// $animated is what a save sends as the record's `animated`, the store's badge: it has to find
// what moves — the animated image (0x82, type 2) or clips (type 5) — wherever it sits, in a group
// or on the always-on screen.
import { test, expect } from "vitest";
import { fork, allSettled } from "effector";
import * as doc from "../src/lib/modules/editor/model/doc.model";
import { newNodeId, type Doc } from "../src/lib/modules/editor/core/document/doc";
import { newAnimated, newGroup, newProc } from "../src/lib/modules/editor/core/document/factory";
import { CALORIES, CLIPS, PANELS } from "../src/lib/modules/editor/core/document/proc";

const withAod = (aod: Doc["screens"][number]["layers"]): Doc => ({
  name: "t",
  nameRaw: "",
  screens: [
    { id: newNodeId(), kind: "main", layers: [newGroup()] },
    { id: newNodeId(), kind: "aod", layers: aod },
  ],
  images: new Map(),
});

const animatedOf = async (d: Doc) => {
  const scope = fork();

  await allSettled(doc.docLoaded, { scope, params: { doc: d, label: "test" } });
  return scope.getState(doc.$animated);
};

test("a face with no animated image isn't animated", async () => {
  expect(await animatedOf(withAod([]))).toBe(false);
});

test("an animated image in a group on the always-on screen counts", async () => {
  const group = { ...newGroup(), children: [newAnimated([])] };

  expect(await animatedOf(withAod([group]))).toBe(true);
});

test("a Watch 3 Pro's clips count, its other self-drawn widgets don't", async () => {
  expect(await animatedOf(withAod([newProc(CLIPS, [])]))).toBe(true);
  expect(await animatedOf(withAod([newProc(PANELS, []), newProc(CALORIES, [])]))).toBe(false);
});
