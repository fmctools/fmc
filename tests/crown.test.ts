import { expect, test } from "vitest";
import { fromLegacy, newImageId, toLegacy } from "$lib/modules/editor/core/document/doc";
import {
  restingCrown,
  turnCrown,
  crownIndex,
  stepsToFrame,
} from "$lib/modules/editor/core/document/crown";
import { newCrown, newAnimated } from "$lib/modules/editor/core/document/factory";
import { animatedIn, crownFrames } from "$lib/modules/editor/core/document/proc";
import { defaultSim, previewSim } from "$lib/modules/editor/core/document/sources";
import { buildBin, parseBin } from "$lib/modules/editor/core/format";
import { faceBin, procNode, squares } from "./proc-face";

test("recognizes Prismatic Time's 43-frame type 2 layout with synthetic artwork", () => {
  const images = Array.from({ length: 43 }, (_, i) => i);
  const layer = procNode({ type: 2, images });

  layer.subs![0].refType = 1;
  layer.subs![1].hex = "02002b00000000000000000000000000000000004100000000";
  const { doc } = fromLegacy(parseBin(faceBin([layer], squares(43))));
  const [crown] = animatedIn(doc.screens[0].layers);

  expect(crownFrames(crown)).toBe(43);
  const out = parseBin(buildBin(toLegacy(doc))).screens[0].subs!.find((l) => l.tag === 0x82)!;

  expect(out.subs![1].hex).toBe(layer.subs![1].hex);
  expect(out.subs![0].images).toHaveLength(43);
  expect(out.subs![0].refType).toBe(1);
});

test("a sweep or a mismatched sequence is not a crown", () => {
  const ids = [newImageId(), newImageId()];
  const l = newCrown(ids, { w: 32, h: 32 });

  expect(crownFrames(l)).toBe(2);
  expect(crownFrames({ ...l, frames: [...ids, newImageId()] })).toBe(0);
  expect(crownFrames({ ...l, meta: { ...l.meta, source: 1 } })).toBe(0);
  expect(crownFrames(newAnimated(ids))).toBe(0);
});

test("preview artwork always starts at rest with the indicator off", () => {
  const sim = previewSim({
    ...defaultSim(),
    crown: turnCrown(restingCrown, [5], 3),
    showCrownIndicator: true,
  });

  expect(sim.crown).toBe(restingCrown);
  expect(sim.showCrownIndicator).toBe(false);
});

test("the last image holds for one turn before reversing, as on Prismatic Time", () => {
  let dial = restingCrown;
  const frames = [40, 1, 1, 1, 1, 1].map((delta) => {
    dial = turnCrown(dial, [43], delta);
    return crownIndex(dial, 43) + 1;
  });

  expect(frames).toEqual([41, 42, 43, 43, 42, 41]);
  expect(dial.turns).toBe(45);
});

test("reproduce the two directions from rest and reversals at frame one", () => {
  function play(steps: number[]) {
    let dial = restingCrown;

    return [
      1,
      ...steps.map((delta) => {
        dial = turnCrown(dial, [5], delta);
        return crownIndex(dial, 5) + 1;
      }),
    ];
  }
  expect(play(Array(11).fill(1))).toEqual([1, 2, 3, 4, 5, 5, 4, 3, 2, 1, 2, 3]);
  expect(play(Array(11).fill(-1))).toEqual([1, 1, 2, 3, 4, 5, 5, 4, 3, 2, 1, 1]);
  expect(play([-1, 1, -1, 1, -1, 1, -1, -1, 1, 1, 1, 1])).toEqual([
    1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 2, 3, 4,
  ]);
});

test("drags and repeated steps agree for layers with different frame counts", () => {
  const counts = [2, 5, 43];
  let dial = restingCrown;

  for (const steps of [-1, 88, -203, 11, -1, 99]) {
    let single = dial;

    for (let i = 0; i < Math.abs(steps); i++) single = turnCrown(single, counts, Math.sign(steps));
    dial = turnCrown(dial, counts, steps);
    expect(dial).toEqual(single);
  }
});

test("the slider reaches the requested frame from either leg, including held frames", () => {
  for (let phase = 0; phase < 10; phase++) {
    const dial = turnCrown(restingCrown, [5], phase - 10);

    for (let frame = 0; frame < 5; frame++) {
      const moved = turnCrown(dial, [5], stepsToFrame(dial, 5, frame));

      expect(crownIndex(moved, 5)).toBe(frame);
    }
  }
});
