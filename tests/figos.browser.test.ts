// A watch running the figOS firmware (device/lib/figos.ts): telling it from another stub, figOS's
// `@APP` lines, where a figOS app goes, and the install, list and remove talks over the channel.
import { expect, test } from "vitest";
import { Watch } from "$lib/modules/device/lib/ble";
import { CMD, crc32 } from "$lib/modules/device/lib/ble-protocol";
import {
  eventLine,
  installOutcome,
  isFigosShell,
  isListEnd,
  msgPayload,
  parseAppLine,
  parseAppList,
  removeOutcome,
} from "$lib/modules/device/lib/figos";
import {
  KIND_SHELL,
  KIND_WASM,
  LOADER_SLOT,
  MODEL_WP2,
  SHELL_SLOT,
  STUB_SLOT,
  WASM_SLOT,
  isFigos,
  planInstall,
  type Wp2State,
} from "$lib/modules/device/lib/wp2";

// a package as wp2apps `pack` writes it; a figOS app (kind 3) is the .wasm module, no relocations
function pack(name: string, kind: number, size = 64, relocs = 0, version = 1) {
  const body = new Uint8Array(size + 4 * relocs).map((_, i) => (i * 7) & 0xff);
  const h = new Uint8Array(64);
  const dv = new DataView(h.buffer);

  h.set(new TextEncoder().encode("WP2A"));
  dv.setUint16(4, 1, true);
  h[6] = kind;
  h[7] = 3;
  h.set(new TextEncoder().encode(name), 8);
  dv.setUint32(32, version, true);
  dv.setUint32(36, size, true);
  dv.setUint32(44, relocs, true);
  dv.setUint32(48, crc32(body), true);
  dv.setUint32(0x34, crc32(h.subarray(0, 0x34)), true);
  const out = new Uint8Array(64 + body.length);

  out.set(h);
  out.set(body, 64);
  return out;
}
const stub = { version: 16, abiMinor: 4, model: MODEL_WP2 };
const figosState = (figos = [] as Wp2State["figos"]): Wp2State => ({
  stub,
  loader: null,
  apps: {},
  figos,
});
const otherState: Wp2State = { stub, loader: null, apps: {}, figos: null };

// ---- telling a figOS watch ----

test("figOS answers INFO of the shell's slot with its header; any other stub with BAD_REQUEST", () => {
  expect(isFigosShell(new Uint8Array([0, ...pack("figOS", KIND_SHELL).subarray(0, 64)]))).toBe(
    true,
  );
  expect(isFigosShell(new Uint8Array([1]))).toBe(false); // another stub
  expect(isFigosShell(new Uint8Array([0]))).toBe(false); // status, no header
  // a shell, but not figOS; figOS's name on an app
  expect(isFigosShell(new Uint8Array([0, ...pack("other", KIND_SHELL).subarray(0, 64)]))).toBe(
    false,
  );
  expect(isFigosShell(new Uint8Array([0, ...pack("figOS", 0).subarray(0, 64)]))).toBe(false);
  expect(isFigos(figosState())).toBe(true);
  expect(isFigos(otherState)).toBe(false);
  expect(isFigos("stock")).toBe(false);
  expect(isFigos(null)).toBe(false);
});

// a watch that answers INFO from a table, MSG with OK, and each console line with figOS's lines
function figosWatch(answers: Record<string, string[]>, shell = true) {
  const w = new Watch();
  const asked: number[] = [];
  const lines: string[] = [];
  let reply = new Uint8Array([0]);

  w.send = async (key, payload) => {
    if (key === CMD.stubInfo) {
      const slot = payload![0];

      asked.push(slot);
      reply =
        slot === STUB_SLOT
          ? new Uint8Array([0, 16, 0, 0, 0, 4])
          : slot === SHELL_SLOT && shell
            ? new Uint8Array([0, ...pack("figOS", KIND_SHELL).subarray(0, 64)])
            : new Uint8Array([slot === SHELL_SLOT ? 1 : 0]);
    } else if (key === CMD.stubMsg) {
      expect(payload![0]).toBe(0xff); // the running app: figOS
      const line = new TextDecoder().decode(payload!.subarray(1));

      lines.push(line);
      reply = new Uint8Array([0]);
      // figOS answers after the MSG's status, on the channel
      setTimeout(() => (answers[line] ?? ["@ERR unknown"]).forEach((l) => w.heard(l)), 5);
    } else if (key !== CMD.stubPing) throw new Error(`unexpected ${key}`);
  };
  w.waitFor = async () => reply;
  return { w, asked, lines };
}

const LIST = [
  "@OK app list",
  '@APP tally "Tally" 2301 bytes v4, running',
  '@APP crash "Crash" 900 bytes, damaged',
  "@APP 2 installed",
];

test("a figOS watch: no slots, no loader, its apps from `app list`", async () => {
  const { w, asked, lines } = figosWatch({ "app list": LIST });
  const state = await w.readWp2();

  expect(asked).toEqual([STUB_SLOT, SHELL_SLOT]);
  expect(lines).toEqual(["app list"]);
  expect(state).toMatchObject({ loader: null, apps: {} });
  expect(state!.figos!.map((a) => [a.id, a.version])).toEqual([
    ["tally", 4],
    ["crash", 0],
  ]);
});

test("figOS not answering `app list` still reads as figOS, with no apps", async () => {
  const { w } = figosWatch({ "app list": ["@ERR busy"] });

  expect((await w.readWp2())!.figos).toEqual([]);
});

test("another stub reads its slots as before, and isn't figOS", async () => {
  const { w, asked } = figosWatch({}, false);
  const state = await w.readWp2();

  expect(state!.figos).toBeNull();
  expect(asked.slice(0, 3)).toEqual([STUB_SLOT, SHELL_SLOT, LOADER_SLOT]);
});

// ---- figOS's lines ----

test("an `app list` line, with v<version> and without it (v0)", () => {
  expect(parseAppLine('@APP tally "Tally" 2301 bytes v4, running')).toEqual({
    id: "tally",
    name: "Tally",
    bytes: 2301,
    version: 4,
    running: true,
    damaged: false,
  });
  expect(parseAppLine('@APP crash "Crash, the bad one" 900 bytes, damaged')).toEqual({
    id: "crash",
    name: "Crash, the bad one",
    bytes: 900,
    version: 0,
    running: false,
    damaged: true,
  });
  expect(parseAppLine('@APP a_b-1 "" 1 bytes v4294967295, running, damaged')).toMatchObject({
    id: "a_b-1",
    version: 4294967295,
    running: true,
    damaged: true,
  });
  for (const other of ["@OK app list", "@APP 2 installed", "@APP installed tally", "hello"])
    expect(parseAppLine(other)).toBeNull();
  expect(isListEnd("@APP 2 installed")).toBe(true);
  expect(isListEnd("@APP installed tally")).toBe(false);
  expect(parseAppList(LIST).map((a) => a.id)).toEqual(["tally", "crash"]);
});

test("install and remove outcomes", () => {
  expect(installOutcome("@APP installed tally")).toEqual({ ok: true, id: "tally" });
  expect(installOutcome("@APP not installed: no room")).toEqual({ ok: false, why: "no room" });
  expect(installOutcome("@APP removed tally")).toBeNull();
  expect(removeOutcome("@APP removed tally")).toEqual({ ok: true, id: "tally" });
  expect(removeOutcome("@APP not removed: no such app")).toEqual({
    ok: false,
    why: "no such app",
  });
  expect(removeOutcome("@OK app remove tally")).toBeNull();
});

test("a console line goes as 0xFF + UTF-8, 128 bytes in all; an EVENT is seq, slot, line", () => {
  expect([...msgPayload("app list")]).toEqual([0xff, ...new TextEncoder().encode("app list")]);
  expect(() => msgPayload("x".repeat(128))).toThrow();
  expect(() => msgPayload("")).toThrow();
  const ev = new Uint8Array([7, 0xff, ...new TextEncoder().encode("@APP installed tally")]);

  expect(eventLine(ev)).toBe("@APP installed tally");
  expect(eventLine(new Uint8Array([7, 0, ...new TextEncoder().encode("hi")]))).toBeNull();
  expect(eventLine(new Uint8Array([7, 0, 0xff]))).toBeNull();
});

// ---- where a package goes ----

test("a figOS app goes to the figOS slot on a figOS watch, and nowhere else", () => {
  const app = pack("tally", KIND_WASM);

  expect(planInstall(app, figosState(), crc32).slot).toBe(WASM_SLOT);
  // an update is the same install
  expect(planInstall(app, figosState([]), crc32).slot).toBe(WASM_SLOT);
  expect(() => planInstall(app, otherState, crc32)).toThrow(/doesn't run the figOS firmware/);
  expect(() => planInstall(pack("tally", KIND_WASM, 64, 2), figosState(), crc32)).toThrow(
    /no relocations/,
  );
  expect(() => planInstall(pack("tally", KIND_WASM, 0x2_0001), figosState(), crc32)).toThrow(
    /too big/,
  );
});

test("a figOS watch takes no native app and no App Loader", () => {
  expect(() => planInstall(pack("workout", 0, 64, 2), figosState(), crc32)).toThrow(
    /figOS apps only/,
  );
  expect(() => planInstall(pack("loader", 1, 64, 2), figosState(), crc32)).toThrow(
    /figOS apps only/,
  );
});

// ---- installing and removing over the channel ----

function installingWatch(after: string[]) {
  const w = new Watch();
  const sent: [number, Uint8Array][] = [];
  let written = 0;
  let last = 0;

  w.send = async (key, payload) => {
    sent.push([key, payload!]);
    last = key;
    if (key === CMD.stubData) written += payload!.length - 4;
    if (key === CMD.stubEnd) setTimeout(() => after.forEach((l) => w.heard(l)), 5);
  };
  w.waitFor = async () => {
    if (last !== CMD.stubData) return new Uint8Array([0]);
    const r = new Uint8Array(5);

    new DataView(r.buffer).setUint32(1, written, true);
    return r;
  };
  return { w, sent };
}

test("a figOS install is BEGIN/DATA/END for 0xFB, then figOS's word on it", async () => {
  const { w, sent } = installingWatch(["@APP installed tally"]);

  expect(await w.installPackage(pack("tally", KIND_WASM, 300), figosState())).toEqual({
    name: "tally",
    slot: WASM_SLOT,
  });
  expect(sent[0][0]).toBe(CMD.stubBegin);
  expect(sent[0][1][0]).toBe(WASM_SLOT);
  expect(sent.some(([k]) => k === CMD.stubEnd)).toBe(true);
});

test("figOS refusing the app fails the install with its reason", async () => {
  const { w } = installingWatch(["@APP not installed: no room"]);

  await expect(w.installPackage(pack("tally", KIND_WASM), figosState())).rejects.toThrow(
    /didn't install tally: no room/,
  );
});

test("`app remove <id>`, and figOS's refusal", async () => {
  const ok = figosWatch({ "app remove tally": ["@OK app remove tally", "@APP removed tally"] });

  await ok.w.figosRemove("tally");
  expect(ok.lines).toEqual(["app remove tally"]);
  const no = figosWatch({ "app remove x": ["@OK app remove x", "@APP not removed: no such app"] });

  await expect(no.w.figosRemove("x")).rejects.toThrow(/no such app/);
});
