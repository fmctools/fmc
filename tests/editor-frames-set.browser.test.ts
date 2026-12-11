// Replacing every frame of a widget at once: files, a folder or a zip, matched to the frames by
// file name in natural order, and refused when the count is not the widget's.
import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import PropsPanel from "$lib/modules/editor/components/PropsPanel.svelte";
import { editorModel } from "$lib/modules/editor/model";
import { framesOf, type Doc } from "$lib/modules/editor/core/document/doc";
import { faceBin, imageNode, squares } from "./proc-face";
import { bundle } from "./zip";

const doc = () => editorModel.$doc.getState() as Doc;
const widget = () => doc().screens[0].layers.find((l) => framesOf(l).length === 3)!;
const widths = () => framesOf(widget()).map((id) => doc().images.get(id)!.w);

async function png(w: number): Promise<Uint8Array> {
  const c = new OffscreenCanvas(w, 4);

  c.getContext("2d")!.fillRect(0, 0, w, 4);
  return new Uint8Array(await (await c.convertToBlob()).arrayBuffer());
}
const file = async (name: string, w: number) => new File([(await png(w)) as BlobPart], name);

async function open() {
  editorModel.loadRequested({ buf: faceBin([imageNode([0, 1, 2])], squares(3)), label: "set" });
  await vi.waitFor(() => expect(editorModel.$loading.getState()).toBe(false));
}

test("files land on the frames in name order, as one undo step", async () => {
  await open();
  const files = [await file("f10.png", 30), await file("f2.png", 20), await file("f1.png", 10)];

  editorModel.framesReplaceRequested({ id: widget().id, files });
  await vi.waitFor(() => expect(widths()).toEqual([10, 20, 30]));
  editorModel.undo();
  expect(widths()).toEqual([4, 4, 4]);
});

test("a zip is opened, its folders and macOS leftovers skipped", async () => {
  await open();
  const zip = await bundle([
    ["set/b.png", await png(12), true],
    ["set/a.png", await png(11), false],
    ["__MACOSX/set/._a.png", new Uint8Array(4), false],
    ["set/c.png", await png(13), true],
    ["set/", new Uint8Array(0), false],
  ]);

  editorModel.framesReplaceRequested({
    id: widget().id,
    files: [new File([zip as BlobPart], "set.zip")],
  });
  await vi.waitFor(() => expect(widths()).toEqual([11, 12, 13]));
});

test("a set of another size is refused and says why", async () => {
  await open();
  const before = doc();

  editorModel.framesReplaceRequested({ id: widget().id, files: [await file("a.png", 9)] });
  await vi.waitFor(() => expect(editorModel.$err.getState()).toMatch(/3/));
  expect(doc()).toBe(before);
});

// a 159-frame clip listed row by row stalled the inspector: past 24 it is one frame on a slider
test("a long set shows one frame, picked on a slider", async () => {
  editorModel.loadRequested({
    buf: faceBin([imageNode([...Array(30).keys()])], squares(30)),
    label: "long",
  });
  await vi.waitFor(() => expect(editorModel.$loading.getState()).toBe(false));
  editorModel.select(doc().screens[0].layers.find((l) => framesOf(l).length === 30)!.id);
  render(PropsPanel);

  await vi.waitFor(() => expect(document.querySelectorAll(".thumb canvas")).toHaveLength(1));
  expect(document.querySelector(".frame-row")).toBeNull();
  const slider = document.querySelector<HTMLInputElement>('.scrub input[type="range"]')!;

  slider.value = "29";
  slider.dispatchEvent(new Event("input", { bubbles: true }));
  await vi.waitFor(() => expect(document.querySelector(".scrub")!.textContent).toContain("29/29"));
});
