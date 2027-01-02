import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import SimPanel from "$lib/modules/editor/components/SimPanel.svelte";
import CrownControl from "$lib/modules/editor/components/CrownControl.svelte";
import { editorModel as model } from "$lib/modules/editor/model";
import { renderDoc } from "$lib/modules/editor/core/render/render";
import { buildBin, parseBin } from "$lib/modules/editor/core/format";
import { fromLegacy, toLegacy } from "$lib/modules/editor/core/document/doc";
import { crownFrames } from "$lib/modules/editor/core/document/proc";
import { faceBin } from "./proc-face";

async function frame(n: number, color: string) {
  const c = new OffscreenCanvas(4, 4);
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 4, 4);
  return new File([await c.convertToBlob()], n + ".png");
}

test("crown input selects frames in filename order without editing the face", async () => {
  model.loadRequested({ buf: faceBin([]), label: "test" });
  await vi.waitFor(() => expect(model.$loading.getState()).toBe(false));
  model.widgetAdded({ kind: "crown", files: [await frame(10, "red"), await frame(2, "blue")] });
  await vi.waitFor(() => expect(model.$crownCount.getState()).toBe(2));
  const doc = model.$doc.getState()!;
  const before = buildBin(toLegacy(doc));
  const reopened = fromLegacy(parseBin(before)).doc;

  expect(reopened.screens[0].layers.map(crownFrames)).toContain(2);
  const canvas = document.createElement("canvas");

  canvas.width = canvas.height = 466;
  const ctx = canvas.getContext("2d")!;
  const red = () => {
    renderDoc(
      ctx,
      doc,
      { assets: doc.images, cache: model.$cache.getState() },
      "main",
      model.$sim.getState(),
    );
    return ctx.getImageData(233, 233, 1, 1).data[0];
  };

  expect(red()).toBe(0);
  render(CrownControl, { count: 2, overlay: true });
  const dial = document.querySelector("[role=slider]")!;

  render(SimPanel);
  const control = document.querySelector<HTMLInputElement>(
    '[role="switch"][aria-label="crown indicator"]',
  )!;

  expect(control.checked).toBe(false);
  expect(control.closest(".switch-row")?.nextElementSibling?.textContent).toContain(
    "widget-slot placeholders",
  );
  expect(dial.querySelector("svg")).toBeNull();
  dial.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(red()).toBe(255));
  control.click();
  await vi.waitFor(() => expect(dial.querySelector("svg")).not.toBeNull());
  expect(red()).toBe(255);
  const step = () =>
    dial.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));

  step();
  expect(red()).toBe(255);
  control.click();
  await vi.waitFor(() => expect(dial.querySelector("svg")).toBeNull());
  step();
  await vi.waitFor(() => expect(red()).toBe(0));
  expect(model.$doc.getState()).toBe(doc);
  expect(buildBin(toLegacy(doc))).toEqual(before);
  model.undo();
  expect(model.$crownCount.getState()).toBe(0);
});
