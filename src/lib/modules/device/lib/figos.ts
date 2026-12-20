// figOS on a CMF Watch Pro 2: the stub of the figOS firmware (cmf-watch-sdk, the `figos` feature) in
// place of the App Loader. It runs figOS apps (WebAssembly, a KIND_WASM package) and nothing else: no
// native apps, no App Loader. What this file knows is the store's contract with it:
//
// - INFO of SHELL_SLOT answers status 0 and the shell's 64-byte header (KIND_SHELL, "figOS") on a
//   figOS watch; any other stub says BAD_REQUEST.
// - A figOS app goes in with BEGIN/DATA/END for WASM_SLOT; END only says the stub kept the file.
//   figOS installs it and says how it went on the channel: `@APP installed <id>`, or
//   `@APP not installed: <why>`.
// - figOS's console takes one line per MSG (`app list`, `app remove <id>`), and answers with `@` lines
//   in channel EVENTs (figOS boards/wp2/firmware/wasm.py is the reference host).
import { KIND_SHELL, STATUS_OK, parsePackageHeader } from "./wp2";

export { KIND_SHELL, KIND_WASM, SHELL_SLOT, WASM_SLOT } from "./wp2";
export const FIGOS_SHELL_NAME = "figOS";
/** The listings' `device` for a figOS app (the store's publish hook sets it for a kind-3 package). */
export const FIGOS_DEVICE = "figos";

/** One installed figOS app, from an `app list` line. */
export interface FigosApp {
  id: string;
  name: string;
  bytes: number;
  /** The package header's version; 0 for an app installed without one (or a figOS that doesn't say). */
  version: number;
  running: boolean;
  damaged: boolean;
}

/** The INFO reply for SHELL_SLOT: is this the figOS firmware's stub? */
export function isFigosShell(reply: Uint8Array): boolean {
  if (reply[0] !== STATUS_OK) return false;
  const h = parsePackageHeader(reply.subarray(1));

  return h !== null && h.kind === KIND_SHELL && h.name === FIGOS_SHELL_NAME;
}

// @APP <id> "<name>" <bytes> bytes v<version>[, running][, damaged]   — the v<version> is new, so optional
const APP_LINE = /^@APP ([a-z0-9_-]{1,15}) "(.*)" (\d+) bytes(?: v(\d+))?((?:, [a-z]+)*)$/;

/** An `app list` line for one app, or null for any other line. */
export function parseAppLine(line: string): FigosApp | null {
  const m = APP_LINE.exec(line.trim());

  if (!m) return null;
  const flags = m[5].split(",").map((f) => f.trim());

  return {
    id: m[1],
    name: m[2],
    bytes: Number(m[3]),
    version: m[4] === undefined ? 0 : Number(m[4]),
    running: flags.includes("running"),
    damaged: flags.includes("damaged"),
  };
}

/** `@APP <N> installed`: the last line of `app list`. */
export const isListEnd = (line: string) => /^@APP \d+ installed$/.test(line.trim());

/** The apps in the lines `app list` answered (`@OK app list`, one line each, the count). */
export const parseAppList = (lines: string[]): FigosApp[] =>
  lines.map(parseAppLine).filter((a): a is FigosApp => a !== null);

export type Outcome = { ok: true; id: string } | { ok: false; why: string };

/** `@APP installed <id>` / `@APP not installed: <why>`; null for any other line. */
export function installOutcome(line: string): Outcome | null {
  return outcome(line.trim(), "installed");
}

/** `@APP removed <id>` / `@APP not removed: <why>`; null for any other line. */
export function removeOutcome(line: string): Outcome | null {
  return outcome(line.trim(), "removed");
}

function outcome(line: string, verb: string): Outcome | null {
  if (line.startsWith(`@APP ${verb} `)) return { ok: true, id: line.slice(`@APP ${verb} `.length) };
  if (line.startsWith(`@APP not ${verb}:`))
    return { ok: false, why: line.slice(`@APP not ${verb}:`.length).trim() };
  return null;
}

/** Is the catalog's package newer than the build on the watch? Versions are the header's u32. */
export const figosUpdate = (installed: FigosApp, catalogVersion: number) =>
  catalogVersion > installed.version;

/** A console line as a MSG payload: 0xFF ("the running app", figOS) and the line, 128 bytes at most. */
export const MSG_MAX = 128;

export function msgPayload(line: string): Uint8Array {
  const text = new TextEncoder().encode(line);
  const out = new Uint8Array(1 + text.length);

  out[0] = 0xff;
  out.set(text, 1);
  if (text.length < 1 || out.length > MSG_MAX)
    throw new Error(`a console line must be 1..${MSG_MAX - 1} bytes`);
  return out;
}

/** An EVENT's plaintext: sequence, slot, then the data; figOS's answers are one `@` line each. */
export function eventLine(payload: Uint8Array): string | null {
  if (payload.length < 3) return null;
  try {
    const s = new TextDecoder("utf-8", { fatal: true }).decode(payload.subarray(2)).trim();

    return s.startsWith("@") ? s : null;
  } catch {
    return null;
  }
}
