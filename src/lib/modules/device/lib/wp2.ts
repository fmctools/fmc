// What the App Loader firmware (fmctools/cmf-watch-sdk) keeps on the watch, as its stub reports
// it — the stub's own release and the package in each slot — and the checks a package passes
// before Watch.installPackage sends it (the same ones the stub runs when it lands).
//
// The stub answers INFO (0x90A0) on the stock command channel, under the session this app already
// holds. Stock firmware passes commands it doesn't know to a default branch that ignores them —
// the branch the stub hooks — so a stock watch simply doesn't answer.

import type { FigosApp } from "./figos";

/** Package slots 0–7 hold apps; L (0xFF) the loader. */
export const APP_SLOTS = 8;
export const LOADER_SLOT = 0xff;
/** INFO for this slot answers the stub's release instead of a header (stub 2+). */
export const STUB_SLOT = 0xfe;
/** figOS (figos.ts): INFO for this slot answers the shell's header on a figOS watch, BAD_REQUEST elsewhere. */
export const SHELL_SLOT = 0xfc;
/** figOS: where a figOS app goes in (W.pkg); figOS installs it from there and deletes it. */
export const WASM_SLOT = 0xfb;
/** Package kinds: 0 app, 1 loader, 2 the figOS shell, 3 a figOS app (the image is a .wasm module). */
export const KIND_SHELL = 2;
export const KIND_WASM = 3;

export const STATUS_OK = 0;
export const STATUS_BAD_REQUEST = 1;

// the stub's model (a 7th StubVersion byte; a Watch Pro 2 stub sends none) and the opcode it takes DATA on:
// the Watch 3 Pro's stock firmware handles 0x90A2 itself (Do Not Disturb sync), so its stub listens on 0x90A9
export const MODEL_WP2 = 1;
export const MODEL_WP3 = 2;
export const DATA_OPCODES: Record<number, number> = { [MODEL_WP2]: 0x90a2, [MODEL_WP3]: 0x90a9 };
/** Package header byte 0x38: the model a loader is built for (0 Watch Pro 2, 2 Watch 3 Pro); 0 for every app. */
export const LOADER_MODEL_OFFSET = 0x38;
const LOADER_MODELS: Record<number, number> = { [MODEL_WP2]: 0, [MODEL_WP3]: 2 };
const MODEL_NAMES: Record<number, string> = {
  [MODEL_WP2]: "Watch Pro 2",
  [MODEL_WP3]: "Watch 3 Pro",
};

export interface Wp2Stub {
  /** 1 for every stub from before the release was readable. */
  version: number;
  /** The highest package abi_minor it takes; unknown on stub 1. */
  abiMinor: number | null;
  /** MODEL_WP2 or MODEL_WP3. */
  model: number;
}

export interface Wp2Package {
  name: string;
  version: number;
  /** 0 app, 1 loader */
  kind: number;
  abiMinor: number;
  size: number;
  /** CRC32 of image ‖ relocation table — the same build has the same one, on the watch and off. */
  crc: number;
}

export interface Wp2State {
  stub: Wp2Stub;
  loader: Wp2Package | null;
  /** slot → package, apps only */
  apps: Record<number, Wp2Package>;
  /**
   * null: the stub isn't figOS's. On a figOS watch: its installed apps, from figOS's `app list` (no
   * slots, no loader there); an empty list also when figOS didn't answer.
   */
  figos?: FigosApp[] | null;
}

/** Does the watch run figOS? Then it takes figOS apps only. */
export const isFigos = (s: Wp2State | "stock" | null | undefined): boolean =>
  Boolean(s && s !== "stock" && s.figos);

export const HEADER_SIZE = 64;

// <4sHBB24sIIIIII8s: magic, abi, kind, abi_minor, name, version, size, entry, relocs, crc, header crc, reserved
export function parsePackageHeader(h: Uint8Array): Wp2Package | null {
  if (h.length < HEADER_SIZE || new TextDecoder().decode(h.subarray(0, 4)) !== "WP2A") return null;
  const dv = new DataView(h.buffer, h.byteOffset, HEADER_SIZE);
  const raw = h.subarray(8, 32);
  const nul = raw.indexOf(0);

  return {
    name: new TextDecoder().decode(nul < 0 ? raw : raw.subarray(0, nul)),
    version: dv.getUint32(32, true),
    kind: h[6],
    abiMinor: h[7],
    size: dv.getUint32(36, true),
    crc: dv.getUint32(48, true),
  };
}

export function parseStubReply(r: Uint8Array): Wp2Stub {
  // an older stub reads 0xFE as a bad slot
  if (r[0] === STATUS_BAD_REQUEST) return { version: 1, abiMinor: null, model: MODEL_WP2 };
  const model = r.length === 7 ? r[6] : MODEL_WP2;

  if ((r.length !== 6 && r.length !== 7) || r[0] !== STATUS_OK || !(model in DATA_OPCODES))
    throw new Error("unexpected stub reply");
  return {
    version: new DataView(r.buffer, r.byteOffset).getUint32(1, true),
    abiMinor: r[5],
    model,
  };
}

// An app's `app_features!` record (cmf-watch-sdk docs/abi-1.4.md, "Watch models"): "WP2F", flags, models, 0, 0
// after the 96×96 icon (a 16-byte "WP2I" descriptor + 96·96·3 pixels), or at image offset 0 without one.
// models: bit (model - 1), 0 = every watch.
const ICON_END = 16 + 96 * 96 * 3;

/** The watch models an app package runs on, as a bit mask (bit MODEL_WP2 - 1, …); 0 = every watch. */
export function appModels(data: Uint8Array): number {
  const image = data.subarray(HEADER_SIZE);
  const ascii = (at: number) => new TextDecoder().decode(image.subarray(at, at + 4));
  const at = ascii(0) === "WP2I" ? ICON_END : 0;

  return ascii(at) === "WP2F" && image.length > at + 5 ? image[at + 5] : 0;
}

/** Is the catalog's build the one on the watch? Same name, same image. */
export const samePackage = (a: Wp2Package, b: Wp2Package) => a.name === b.name && a.crc === b.crc;

// ---- installing ----

export const STATUS_NAMES = [
  "OK",
  "bad request",
  "storage error",
  "out of sequence",
  "checksum mismatch",
  "busy",
  "invalid package",
  "no app",
  "full",
  "paused",
];
/** Bytes per DATA request: the stub's MAX_DATA, and what keeps a request in one BLE frame. */
export const MAX_DATA = 128;
// cmf-watch-sdk layout.rs LOADER_SIZE: stub 11 raised it from 64 to 128 KiB
const loaderSize = (stub: number) => (stub >= 11 ? 0x2_0000 : 0x1_0000);
const APP_SIZE = 0x2_0000;
// stub 1 doesn't say which abi_minor it takes; every stub on a watch so far takes 3
const DEFAULT_ABI_MINOR = 3;
// Widget icons (cmf-watch-sdk docs/app-icons.md): an optional trailer after the relocation table,
// outside the header's sizes and body CRC — "WP2W", version 1, count 1..16, size 40, 0, crc32 of the
// pixels, count × 40·40·3 bytes. Stubs before 10 refuse any byte past the relocations.
const STUB_TRAILER = 10;
const ICON_BYTES = 40 * 40 * 3;

function trailerOk(t: Uint8Array, crc32: (d: Uint8Array) => number) {
  if (t.length < 12 || new TextDecoder().decode(t.subarray(0, 4)) !== "WP2W") return false;
  const [version, count, side, zero] = t.subarray(4, 8);

  return (
    version === 1 &&
    count >= 1 &&
    count <= 16 &&
    side === 40 &&
    zero === 0 &&
    t.length === 12 + count * ICON_BYTES &&
    crc32(t.subarray(12)) === new DataView(t.buffer, t.byteOffset + 8, 4).getUint32(0, true)
  );
}

/**
 * The stub's own checks (wp2-core pkg.rs: parse_header, check_slot, the body CRC), run before a
 * byte goes out so a package that would be refused at the end isn't sent first. Returns the slot
 * it goes to: L for a loader, else the slot that already holds an app of that name (an update
 * replaces it), else the first free one — and `body`, what goes out: the package whole, or for a
 * stub before 10 without its widget icon trailer.
 */
export function planInstall(data: Uint8Array, state: Wp2State, crc32: (d: Uint8Array) => number) {
  const fail = (why: string) => {
    throw new Error(`can't install this package: ${why}`);
  };
  const h = parsePackageHeader(data);

  if (!h) fail("not a .wp2app");
  const pkg = h!;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);

  if (crc32(data.subarray(0, 0x34)) !== dv.getUint32(0x34, true)) fail("header checksum");
  if (dv.getUint16(4, true) !== 1) fail("unknown ABI");
  const maxMinor = state.stub.abiMinor ?? DEFAULT_ABI_MINOR;

  if (pkg.abiMinor > maxMinor)
    fail(`it needs app ABI 1.${pkg.abiMinor}, the watch's App Loader takes up to 1.${maxMinor}`);
  const relocs = dv.getUint32(44, true);

  if (pkg.size > (pkg.kind === 1 ? loaderSize(state.stub.version) : APP_SIZE))
    fail("too big for its slot");
  const end = HEADER_SIZE + pkg.size + 4 * relocs;

  if (data.length < end) fail("truncated or padded");
  if (data.length > end && !trailerOk(data.subarray(end), crc32))
    fail("broken widget icon trailer");
  if (crc32(data.subarray(HEADER_SIZE, end)) !== pkg.crc) fail("body checksum");
  const body = state.stub.version < STUB_TRAILER ? data.subarray(0, end) : data;

  let slot: number;

  // figOS takes figOS apps and nothing else; any other stub takes no figOS app
  if (isFigos(state) && pkg.kind !== KIND_WASM)
    fail("the watch runs figOS, which takes figOS apps only");
  if (pkg.kind === KIND_WASM) {
    if (!isFigos(state)) fail("it's a figOS app, and the watch doesn't run the figOS firmware");
    if (relocs !== 0 || data.length !== end) fail("a figOS app has no relocations or trailer");
    slot = WASM_SLOT;
  } else if (pkg.kind === 1) {
    if (data[LOADER_MODEL_OFFSET] !== LOADER_MODELS[state.stub.model])
      fail(`it's an App Loader for another watch, not the ${MODEL_NAMES[state.stub.model]}`);
    slot = LOADER_SLOT;
  } else if (pkg.kind === 0) {
    const models = appModels(data);

    if (models && !(models & (1 << (state.stub.model - 1))))
      fail(`it's an app for another watch, not the ${MODEL_NAMES[state.stub.model]}`);
    const same = Object.entries(state.apps).find(([, p]) => p.name === pkg.name);
    const free = Array.from({ length: APP_SLOTS }, (_, i) => i).find((i) => !state.apps[i]);

    if (same) slot = Number(same[0]);
    else if (free !== undefined) slot = free;
    else throw new Error(`all ${APP_SLOTS} app slots are taken — remove an app on the watch first`);
  } else throw new Error("can't install this package: unknown kind");
  return { pkg, slot: slot!, body };
}

// ---- the emoji pack (cmf-watch-sdk docs/emoji.md) ----
/** Where the stub takes an emoji pack: raw font bytes, not a .wp2app. */
export const EMOJI_SLOT = 0xfd;
/** The first stub that takes one; an older stub answers BAD_REQUEST. */
export const EMOJI_STUB = 15;
const EMOJI_MAX = 1024;
const EMOJI_SIDE = 30;
const EMOJI_HEADER = 16;
const EMOJI_ENTRY = 16;

/**
 * The stub's own rules for a pack (wp2-core emoji::Check), run before a byte goes out: header
 * `u32 0, u32 count, 8 zero bytes`, 1..1024 entries with code points ascending and ≤ U+10FFFF,
 * every glyph 30 × 30 with its pixels past the index and inside the file. The stock reader trusts
 * the file at every boot, so a pack that broke it would break every start — the stub checks again
 * at END. And the watch: a Watch Pro 2 stub of `minStub` (at least 15) or newer, not figOS.
 * Returns the number of emoji.
 */
export function checkEmojiPack(data: Uint8Array, state: Wp2State, minStub = EMOJI_STUB) {
  const fail = (why: string) => {
    throw new Error(`can't install this package: ${why}`);
  };

  if (state.stub.model !== MODEL_WP2 || isFigos(state))
    fail("emoji packs are for the Watch Pro 2 only");
  if (state.stub.version < Math.max(EMOJI_STUB, minStub))
    fail("the watch's App Loader is too old for this emoji pack");
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = data.length >= EMOJI_HEADER ? dv.getUint32(4, true) : 0;
  const index = EMOJI_HEADER + count * EMOJI_ENTRY;
  const bad = () => fail("not an emoji pack");

  if (
    count < 1 ||
    count > EMOJI_MAX ||
    data.length < index ||
    dv.getUint32(0, true) !== 0 ||
    dv.getUint32(8, true) !== 0 ||
    dv.getUint32(12, true) !== 0
  )
    bad();
  let last = -1;

  for (let i = 0; i < count; i++) {
    const at = EMOJI_HEADER + i * EMOJI_ENTRY;
    const cp = dv.getUint32(at, true);
    const off = dv.getUint32(at + 8, true);

    if (
      cp <= last ||
      cp > 0x10ffff ||
      dv.getUint16(at + 4, true) !== EMOJI_SIDE ||
      dv.getUint16(at + 6, true) !== EMOJI_SIDE ||
      off < index ||
      off + EMOJI_SIDE * EMOJI_SIDE * 3 > data.length
    )
      bad();
    last = cp;
  }
  return count;
}
