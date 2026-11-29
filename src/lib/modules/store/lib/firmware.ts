// What the `kind` and `tested` selects on a firmware record mean to a reader. The keys are the
// schema's values (1754000000_store.js in fmc_pocketbase) and change together with it.
import { DEFAULT_DEVICE } from "$lib/modules/market/lib/devices";
import { BOARDS } from "$lib/modules/device/lib/ota-image";

// The words for each kind (label, hint) are in ../i18n.ts under `kinds`, by the same key.
const ICONS = {
  patched: "build",
  custom: "science",
  stock: "history",
  // not an OTA image: loader.wp2app, installed over the App Loader's own channel into slot L
  loader: "apps",
  unknown: "memory",
} as const;

export type KindKey = keyof typeof ICONS;

export interface FirmwareKind {
  key: KindKey;
  /** A Material Symbols name. */
  icon: string;
}

/** The App Loader's loader package — installed, never flashed. */
export const isLoader = (kind: unknown) => kind === "loader";

export const firmwareKind = (kind: unknown): FirmwareKind => {
  const key = (Object.hasOwn(ICONS, String(kind)) ? String(kind) : "unknown") as KindKey;

  return { key, icon: ICONS[key] };
};

/** Proven on a physical watch, or only in the emulator — or nobody said. */
export const testedOnHardware = (tested: unknown): boolean => tested === "hardware";
/** The key of its label in the dictionary's `tested`, or null when nobody said. */
export const testedKey = (tested: unknown): "hardware" | "emulator" | null =>
  tested === "hardware" || tested === "emulator" ? tested : null;

/**
 * The watches FMC can flash: those with a known board (ota-image.ts BOARDS), whose stock OTA sequence
 * Watch.flashFirmware speaks. A record that doesn't name a device is for DEFAULT_DEVICE, like a face.
 */
export const recordDevice = (device: unknown): string => String(device || DEFAULT_DEVICE);
export const flashable = (device: unknown) => Object.hasOwn(BOARDS, recordDevice(device));

export interface ReleaseNote {
  /** "Stub 9" for the patched firmware, the App Loader's version otherwise. */
  title: string;
  /** Markdown. */
  notes: string;
}

/**
 * A record's `changelog` (`[{version, stub?, notes}]`, newest first; fmc_pocketbase
 * 1755300000_firmware_changelog.js), the same list FMC Companion shows under What's new.
 * Entries without notes are dropped; anything that isn't such a list reads as none.
 */
export const releaseNotes = (changelog: unknown): ReleaseNote[] =>
  (Array.isArray(changelog) ? changelog : [])
    .filter((e) => e && typeof e.notes === "string" && e.notes.trim())
    .map((e) => ({
      title: typeof e.stub === "number" && e.stub > 0 ? `Stub ${e.stub}` : String(e.version ?? ""),
      notes: e.notes,
    }));
