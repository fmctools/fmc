// Emoji packs (cmf-watch-sdk docs/emoji.md): the stub's rules run before a byte goes out, the
// install is BEGIN/DATA/END into slot 0xFD, and the pack page shows the licence in full.
import { expect, test } from "vitest";
import { render } from "vitest-browser-svelte";
import type { RecordModel } from "pocketbase";
import { Watch } from "$lib/modules/device/lib/ble";
import { CMD } from "$lib/modules/device/lib/ble-protocol";
import {
  EMOJI_SLOT,
  MODEL_WP2,
  MODEL_WP3,
  checkEmojiPack,
  type Wp2State,
} from "$lib/modules/device/lib/wp2";
import EmojiPackPage from "$lib/modules/store/pages/emoji-pack.svelte";
import { loadEmojiPackFx } from "$lib/modules/store/model/store.api";

const GLYPH = 30 * 30 * 3;

// a pack as `wp2apps emoji pack` writes it: header, index, 30 × 30 glyphs
function font(cps: number[]) {
  const index = 16 + 16 * cps.length;
  const data = new Uint8Array(index + GLYPH * cps.length);
  const dv = new DataView(data.buffer);

  dv.setUint32(4, cps.length, true);
  cps.forEach((cp, i) => {
    const at = 16 + 16 * i;

    dv.setUint32(at, cp, true);
    dv.setUint16(at + 4, 30, true);
    dv.setUint16(at + 6, 30, true);
    dv.setUint32(at + 8, index + GLYPH * i, true);
    dv.setUint16(at + 12, 33, true);
    dv.setUint16(at + 14, 7, true);
  });
  return data;
}
const state = (version: number, model = MODEL_WP2): Wp2State => ({
  stub: { version, abiMinor: 3, model },
  loader: null,
  apps: {},
  figos: null,
});

test("a pack passes the stub's rules on a Watch Pro 2 stub 15+", () => {
  expect(checkEmojiPack(font([0x1f53e, 0x1f600]), state(15))).toBe(2);
});

test("the wrong watch, an old stub and a broken pack are refused before sending", () => {
  const ok = font([0x1f600, 0x1f601]);

  expect(() => checkEmojiPack(ok, state(15, MODEL_WP3))).toThrow(/Watch Pro 2 only/);
  expect(() => checkEmojiPack(ok, state(14))).toThrow(/too old/);
  // the record asks for a newer stub than 15
  expect(() => checkEmojiPack(ok, state(15), 16)).toThrow(/too old/);
  expect(() => checkEmojiPack(font([0x1f601, 0x1f600]), state(15))).toThrow(/not an emoji pack/);
  expect(() => checkEmojiPack(font([]), state(15))).toThrow(/not an emoji pack/);
  expect(() => checkEmojiPack(ok.subarray(0, ok.length - 1), state(15))).toThrow(
    /not an emoji pack/,
  );
  const wide = font([0x1f600]);

  new DataView(wide.buffer).setUint16(16 + 4, 31, true);
  expect(() => checkEmojiPack(wide, state(15))).toThrow(/not an emoji pack/);
});

test("the install is BEGIN/DATA/END for slot 0xFD, the whole font", async () => {
  const w = new Watch();
  const sent: [number, Uint8Array][] = [];
  let written = 0;
  let last = 0;

  w.send = async (key, payload) => {
    sent.push([key, payload!]);
    last = key;
    if (key === CMD.stubData) written += payload!.length - 4;
  };
  w.waitFor = async () => {
    if (last !== CMD.stubData) return new Uint8Array([0]);
    const r = new Uint8Array(5);

    new DataView(r.buffer).setUint32(1, written, true);
    return r;
  };
  const data = font([0x1f600, 0x1f601]);
  const progress: number[] = [];

  await w.installEmoji(data, state(15), "Twemoji", 15, (p) => progress.push(p));
  expect(sent[0][0]).toBe(CMD.stubBegin);
  expect(sent[0][1][0]).toBe(EMOJI_SLOT);
  expect(new DataView(sent[0][1].buffer).getUint32(1, true)).toBe(data.length);
  expect(written).toBe(data.length);
  expect(sent.at(-1)![0]).toBe(CMD.stubEnd);
  expect(progress.at(-1)).toBe(100);
});

const record: RecordModel = {
  collectionId: "emoji_packs",
  collectionName: "emoji_packs",
  id: "twemoji1",
  slug: "twemoji",
  name: "Twemoji",
  summary: "Twitter's emoji",
  version: "16.0.1",
  glyphs: 525,
  size: 1_420_000,
  stub: 15,
  file: "emoji28_x1.font",
  licence: "Copyright 2020 Twitter, Inc and other contributors\nGraphics licensed under CC-BY 4.0",
  published: true,
  created: "2026-12-20",
  updated: "2026-12-20",
};

test("the pack page shows its numbers and the licence in full", async () => {
  loadEmojiPackFx.use(() => record);
  const screen = await render(EmojiPackPage, { id: record.id });

  await expect.element(screen.getByRole("heading", { name: "Twemoji" })).toBeInTheDocument();
  await expect.element(screen.getByText("525")).toBeInTheDocument();
  await expect.element(screen.getByText("1.4 MB")).toBeInTheDocument();
  await expect.element(screen.getByText(/Graphics licensed under CC-BY 4\.0/)).toBeInTheDocument();
  await expect.element(screen.getByRole("button", { name: /Connect/ })).toBeInTheDocument();
  await expect
    .element(screen.getByRole("link", { name: /Download/ }))
    .toHaveAttribute("href", expect.stringContaining("download="));
});
