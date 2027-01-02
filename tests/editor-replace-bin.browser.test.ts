// Replacing an open own watchface's contents from a local .bin keeps the backing record
// attached ($openedWf / $faceKey), marks the document dirty for Save/Update, and keeps the
// record's full name instead of truncating it to the .bin header's 15-byte limit.
import { expect, test, vi } from "vitest";
import type { RecordModel } from "pocketbase";
import { editorModel } from "$lib/modules/editor/model";
import { marketModel } from "$lib/modules/market/model";
import { type Doc } from "$lib/modules/editor/core/document/doc";
import { faceBin, imageNode, squares } from "./proc-face";

const doc = () => editorModel.$doc.getState() as Doc;

const ownRecord = {
  id: "rec_own_1",
  name: "My Published Watchface Long Name",
  owner: "user_1",
  published: true,
} as unknown as RecordModel;

test("replacing from a .bin swaps layers, marks dirty, and keeps record and name", async () => {
  marketModel.openedWfSet(ownRecord);
  editorModel.loadRequested({
    buf: faceBin([imageNode([0])], squares(1)),
    label: ownRecord.name,
    key: ownRecord.id,
  });
  await vi.waitFor(() => expect(editorModel.$loading.getState()).toBe(false));
  expect(editorModel.$dirty.getState()).toBe(false);
  expect(doc().screens[0].layers).toHaveLength(2);

  const replacement = faceBin([imageNode([0, 1]), imageNode([2])], squares(3));

  editorModel.loadRequested({
    buf: replacement,
    label: "v2.bin",
    key: ownRecord.id,
    dirty: true,
    name: ownRecord.name,
  });
  await vi.waitFor(() => expect(editorModel.$loading.getState()).toBe(false));

  expect(doc().screens[0].layers).toHaveLength(3);
  expect(doc().name).toBe(ownRecord.name);
  expect(editorModel.$dirty.getState()).toBe(true);
  expect(editorModel.$faceKey.getState()).toBe(ownRecord.id);
  expect(marketModel.$openedWf.getState()?.id).toBe(ownRecord.id);
});

test("a malformed replacement .bin reports an error without dropping the open document", async () => {
  marketModel.openedWfSet(ownRecord);
  editorModel.loadRequested({
    buf: faceBin([imageNode([0])], squares(1)),
    label: ownRecord.name,
    key: ownRecord.id,
  });
  await vi.waitFor(() => expect(editorModel.$loading.getState()).toBe(false));
  const before = doc();

  editorModel.loadRequested({
    buf: new Uint8Array(16),
    label: "broken.bin",
    key: ownRecord.id,
    dirty: true,
    name: ownRecord.name,
  });
  await vi.waitFor(() => expect(editorModel.$err.getState()).toContain("broken.bin"));

  expect(doc()).toBe(before);
  expect(marketModel.$openedWf.getState()?.id).toBe(ownRecord.id);
});
