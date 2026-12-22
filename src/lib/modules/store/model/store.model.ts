// The store's curated shelves — apps and firmware — as effector stores.
//
// Two shelves with the same life: a list fetched once per session, and one record behind a
// detail page. The detail page is a deep link, so it always asks for its record; when the list
// is already here it shows that copy first and the fetch only refreshes it.
import { combine, createEvent, createStore, sample, type Effect, type StoreValue } from "effector";
import {
  EMOJI_STUB,
  isFigos,
  KIND_WASM,
  samePackage,
  type Wp2Package,
  type Wp2State,
} from "$lib/modules/device/lib/wp2";
import { FIGOS_DEVICE, figosUpdate } from "$lib/modules/device/lib/figos";
import type { RecordModel } from "pocketbase";
import { bleModel } from "$lib/modules/device/model";
import { flashable, isLoader, recordDevice } from "../lib/firmware";
import { watchDevice } from "$lib/modules/device/lib/ota-image";
import { DEFAULT_DEVICE, DEVICES, matchesDevice } from "$lib/modules/market/lib/devices";
import * as storeApi from "./store.api";
import { t } from "../i18n";
import { $appsView, selectApps, type WatchShelf } from "./apps-view.model";
export { $appsView, appsViewPatched } from "./apps-view.model";

type StoreDict = StoreValue<typeof t>;

// a failed download in the reader's language; anything else (offline, a bad package) as it came
const fetchErrText = (dict: StoreDict, e: Error) =>
  e instanceof storeApi.FetchError ? dict.downloadFailed(e.status) : e.message;

export { appDownloadUrl, emojiFileUrl, firmwareDownloadUrl } from "./store.api";

export const $storeErr = createStore("");

function shelf(loadListFx: Effect<void, RecordModel[]>, loadOneFx: Effect<string, RecordModel>) {
  const $list = createStore<RecordModel[]>([]);
  const $loaded = createStore(false);
  const $id = createStore("");
  const $one = createStore<RecordModel | null>(null);
  const listRequested = createEvent();
  const oneRequested = createEvent<string>();

  sample({
    clock: listRequested,
    source: $loaded,
    filter: (loaded) => !loaded,
    target: loadListFx,
  });
  sample({
    clock: loadListFx.doneData,
    target: $list,
  });
  sample({
    clock: loadListFx.done,
    fn: () => true,
    target: $loaded,
  });

  sample({
    clock: oneRequested,
    target: [$id, loadOneFx],
  });
  sample({
    clock: oneRequested,
    source: $list,
    fn: (list, id) => list.find((rec) => rec.id === id) ?? null,
    target: $one,
  });
  // a slow answer for the page you already left must not replace the one you are on
  sample({
    clock: loadOneFx.done,
    source: $id,
    filter: (id, { params }) => id === params,
    fn: (_, { result }) => result,
    target: $one,
  });

  sample({
    clock: [listRequested, oneRequested],
    fn: () => "",
    target: $storeErr,
  });
  // a missing record is the page's own "not found", not an error banner
  sample({
    clock: loadListFx.failData,
    fn: (e) => e.message,
    target: $storeErr,
  });

  return { $list, $one, listRequested, oneRequested };
}

const apps = shelf(storeApi.loadAppsFx, storeApi.loadAppFx);
const firmwares = shelf(storeApi.loadFirmwaresFx, storeApi.loadFirmwareFx);

export const $apps = apps.$list;
/**
 * Which listings the connected watch takes: a figOS watch figOS apps only, any other watch none of
 * them; null with no watch (or before the watch has said what it runs).
 */
export const $watchShelf = combine(
  bleModel.$bleInfo,
  bleModel.$wp2,
  (info, wp2): WatchShelf | null => (isFigos(wp2) ? "figos" : info && wp2 ? "other" : null),
);
export const $shownApps = combine($apps, $appsView, $watchShelf, (apps, view, shelf) =>
  selectApps(apps, view, shelf),
);
export const $app = apps.$one;
export const $appsLoading = storeApi.loadAppsFx.pending;
export const $appLoading = storeApi.loadAppFx.pending;
export const appsRequested = apps.listRequested;
export const appRequested = apps.oneRequested;

export const $firmwares = firmwares.$list;
// "" — every watch. The page's `?device=` is the source; this mirrors it, so the detail page
// can link back to the same shelf. A value that names no watch reads as every watch.
export const firmwareDeviceChanged = createEvent<string>();
export const $firmwareDevice = createStore("").on(firmwareDeviceChanged, (_, device) =>
  DEVICES.some((d) => d.value === device) ? device : "",
);
/** The shelf's URL with the filter on it: where a firmware page's back button goes. */
export const $firmwaresHref = $firmwareDevice.map((device) =>
  device ? `/firmware?device=${device}` : "/firmware",
);
export const $shownFirmwares = combine($firmwares, $firmwareDevice, (list, device) =>
  list.filter((fw) => matchesDevice(recordDevice(fw.device), device)),
);
/** The watches the shelf has images for, so the filter never offers an empty shelf. */
export const $firmwareDevices = $firmwares.map((list) =>
  DEVICES.filter((d) => list.some((fw) => recordDevice(fw.device) === d.value)),
);
export const $firmware = firmwares.$one;
export const $firmwaresLoading = storeApi.loadFirmwaresFx.pending;
export const $firmwareLoading = storeApi.loadFirmwareFx.pending;
export const firmwaresRequested = firmwares.listRequested;
export const firmwareRequested = firmwares.oneRequested;

// The firmware page keeps its download behind a tick: an image can brick the watch, and the
// reader should have said so themselves. Asked again for every image.
export const $riskAccepted = createStore(false);
export const riskAcceptedSet = createEvent<boolean>();

sample({
  clock: riskAcceptedSet,
  target: $riskAccepted,
});
sample({
  clock: firmwareRequested,
  fn: () => false,
  target: $riskAccepted,
});

// Flashing from the page: only after the tick, and only an image that's on the record. The bytes are fetched here and handed to the
// device model, which checks them again and owns the watch.
export const flashRequested = createEvent();
// 0–100 while the image comes down, null otherwise — the flash's own progress is the device model's
export const $imageProgress = createStore<number | null>(null);
const imageProgressed = createEvent<number>();

sample({
  clock: imageProgressed,
  target: $imageProgress,
});
export const downloadRequested = createEvent();
export const $imageSaving = storeApi.saveFirmwareImageFx.pending;

sample({
  clock: downloadRequested,
  source: { rec: $firmware, accepted: $riskAccepted },
  filter: ({ rec, accepted }) => Boolean(rec?.image) && accepted,
  fn: ({ rec }) => ({ rec: rec!, onProgress: imageProgressed }),
  target: storeApi.saveFirmwareImageFx,
});
export const $imageFetching = storeApi.fetchFirmwareImageFx.pending;
export const $imageErr = createStore("");

/**
 * The connected watch isn't the one this record is for (a Watch 3 Pro on a Watch Pro 2 image,
 * or a watch FMC doesn't know): the page says so and Install is off. Download stays.
 */
export const $wrongWatch = combine($firmware, bleModel.$bleInfo, (rec, info) =>
  rec && info ? watchDevice(info.name) !== recordDevice(rec.device) : false,
);

sample({
  clock: flashRequested,
  source: { rec: $firmware, accepted: $riskAccepted, wrong: $wrongWatch },
  // a loader package isn't an OTA image (the image gate would refuse it anyway), and another
  // watch's image never leaves the page: the board check in ota-image.ts is the second line
  filter: ({ rec, accepted, wrong }) =>
    Boolean(rec?.image) && !isLoader(rec?.kind) && flashable(rec?.device) && accepted && !wrong,
  fn: ({ rec }) => ({ rec: rec!, onProgress: imageProgressed }),
  target: storeApi.fetchFirmwareImageFx,
});
sample({
  clock: storeApi.fetchFirmwareImageFx.done,
  fn: ({ params, result }) => ({ image: result, device: params.rec.device }),
  target: bleModel.firmwareFlashRequested,
});
sample({
  clock: [storeApi.fetchFirmwareImageFx.failData, storeApi.saveFirmwareImageFx.failData],
  source: t,
  fn: fetchErrText,
  target: $imageErr,
});
sample({
  clock: [flashRequested, downloadRequested, firmwareRequested],
  fn: () => "",
  target: $imageErr,
});
sample({
  clock: [
    storeApi.fetchFirmwareImageFx.finally,
    storeApi.saveFirmwareImageFx.finally,
    storeApi.fetchLoaderPackageFx.finally,
    firmwareRequested,
  ],
  fn: () => null,
  target: $imageProgress,
});

// a result belongs to the page it happened on
sample({
  clock: firmwareRequested,
  target: bleModel.otaReset,
});

// ---- what's on the watch: installed / update available ----
// Every store page asks once a watch is connected, and a connection made while on one asks too. A stock watch costs one unanswered
// request (see Watch.readWp2).
sample({
  clock: [bleModel.connected, appsRequested, appRequested, firmwaresRequested, firmwareRequested],
  source: { info: bleModel.$bleInfo, wp2: bleModel.$wp2 },
  filter: ({ info, wp2 }) => Boolean(info) && !wp2,
  target: bleModel.wp2Requested,
});

// the catalog side of the comparison: each app's package header, fetched once the watch has
// reported something to compare with
const $appHeaders = createStore<Record<string, Wp2Package>>({});

sample({
  clock: [bleModel.$wp2.updates, apps.$list.updates, apps.$one.updates],
  source: { wp2: bleModel.$wp2, list: apps.$list, one: apps.$one, have: $appHeaders },
  filter: ({ wp2 }) => Boolean(wp2) && wp2 !== "stock",
  fn: ({ list, one, have }) => [...list, ...(one ? [one] : [])].filter((rec) => !have[rec.id]),
  target: storeApi.fetchAppHeadersFx,
});
sample({
  clock: storeApi.fetchAppHeadersFx.doneData,
  source: $appHeaders,
  fn: (have, got) => ({ ...have, ...got }),
  target: $appHeaders,
});

export type OnWatch = "installed" | "update";
/** app record id → how its build compares with the one on the watch; absent = not installed */
export const $appsOnWatch = combine(bleModel.$wp2, $appHeaders, (wp2, headers) => {
  const out: Record<string, OnWatch> = {};

  if (!wp2 || wp2 === "stock") return out;
  // figOS lists its apps by id (the package name) and version: a newer package is an update
  if (isFigos(wp2)) {
    for (const [id, h] of Object.entries(headers)) {
      const there = h.kind === KIND_WASM && wp2.figos!.find((a) => a.id === h.name);

      if (there) out[id] = figosUpdate(there, h.version) ? "update" : "installed";
    }
    return out;
  }
  const installed = Object.values(wp2.apps);

  for (const [id, h] of Object.entries(headers)) {
    const there = installed.find((p) => p.name === h.name);

    if (there) out[id] = samePackage(there, h) ? "installed" : "update";
  }
  return out;
});

// loader records: their package header, for the comparison with the loader on the watch
const $loaderHeaders = createStore<Record<string, Wp2Package>>({});

sample({
  clock: [bleModel.$wp2.updates, firmwares.$list.updates, firmwares.$one.updates],
  source: { wp2: bleModel.$wp2, list: firmwares.$list, one: firmwares.$one, have: $loaderHeaders },
  filter: ({ wp2 }) => Boolean(wp2) && wp2 !== "stock",
  fn: ({ list, one, have }) =>
    [...list, ...(one ? [one] : [])].filter(
      (rec) => isLoader(rec.kind) && rec.image && !have[rec.id],
    ),
  target: storeApi.fetchLoaderHeadersFx,
});
sample({
  clock: storeApi.fetchLoaderHeadersFx.doneData,
  source: $loaderHeaders,
  fn: (have, got) => ({ ...have, ...got }),
  target: $loaderHeaders,
});

// a firmware record against the watch: null when there's nothing to say — no watch, a stock
// watch, another watch's record, an image without the stub (every stock image), or an older one
// than the watch runs. A loader record is
// compared by its build (CRC) with the loader in slot L; an image by its `stub` number.
const stubState = (
  wp2: Wp2State | "stock" | null,
  rec: RecordModel | null,
  loaders: Record<string, Wp2Package>,
): OnWatch | null => {
  // figOS takes no firmware update or App Loader from the shelf
  if (!rec || !flashable(rec.device) || isFigos(wp2)) return null;
  if (isLoader(rec.kind)) {
    const h = loaders[rec.id];

    if (!wp2 || wp2 === "stock" || !h) return null;
    return wp2.loader && samePackage(wp2.loader, h) ? "installed" : "update";
  }
  const stub = Number(rec.stub) || 0;

  if (!wp2 || wp2 === "stock" || !stub) return null;
  if (stub > wp2.stub.version) return "update";
  return stub === wp2.stub.version ? "installed" : null;
};
export const $firmwareOnWatch = combine(bleModel.$wp2, firmwares.$one, $loaderHeaders, stubState);
export const $firmwaresOnWatch = combine(
  bleModel.$wp2,
  firmwares.$list,
  $loaderHeaders,
  (wp2, list, loaders) =>
    Object.fromEntries(list.map((rec) => [rec.id, stubState(wp2, rec, loaders)])),
);

// ---- installing a package: an app from its page, the loader from the firmware shelf ----
// The loader wants the tick, like every firmware record; an app doesn't — it can't touch the
// firmware.
export const appInstallRequested = createEvent();
export const loaderInstallRequested = createEvent();
export const $packageFetching = combine(
  storeApi.fetchAppPackageFx.pending,
  storeApi.fetchLoaderPackageFx.pending,
  (a, b) => a || b,
);

/**
 * Why the connected watch can't take this app, or false: the record names one watch (its package
 * declares it) and this is another (`model`); a figOS app on a watch without figOS (`needsFigos`);
 * any other app on a figOS watch (`figosOnly`). The page says so and Install is off; planInstall
 * checks the package again.
 */
export const $appWrongWatch = combine(
  apps.$one,
  bleModel.$bleInfo,
  bleModel.$wp2,
  (rec, info, wp2): false | "model" | "needsFigos" | "figosOnly" => {
    if (!rec || !info) return false;
    if (rec.device === FIGOS_DEVICE) return wp2 && !isFigos(wp2) ? "needsFigos" : false;
    if (isFigos(wp2)) return "figosOnly";
    return rec.device && watchDevice(info.name) !== rec.device ? "model" : false;
  },
);

/** The package name (on figOS, the app's id) of the app on the page, once its header is here. */
export const $appPackageName = combine(apps.$one, $appHeaders, (rec, headers) =>
  rec ? (headers[rec.id]?.name ?? null) : null,
);
/** Remove the page's app from a figOS watch. */
export const appRemoveRequested = createEvent();

sample({
  clock: appRemoveRequested,
  source: { name: $appPackageName, figos: bleModel.$figos },
  filter: ({ name, figos }) => figos && Boolean(name),
  fn: ({ name }) => name!,
  target: bleModel.figosRemoveRequested,
});

sample({
  clock: appInstallRequested,
  source: { rec: apps.$one, wrong: $appWrongWatch },
  filter: ({ rec, wrong }) => Boolean(rec?.package) && !wrong,
  fn: ({ rec }) => rec!,
  target: storeApi.fetchAppPackageFx,
});
sample({
  clock: loaderInstallRequested,
  source: { rec: $firmware, accepted: $riskAccepted, wrong: $wrongWatch, figos: bleModel.$figos },
  // figOS runs no App Loader
  filter: ({ rec, accepted, wrong, figos }) =>
    Boolean(rec?.image) &&
    isLoader(rec?.kind) &&
    flashable(rec?.device) &&
    accepted &&
    !wrong &&
    !figos,
  fn: ({ rec }) => ({ rec: rec!, onProgress: imageProgressed }),
  target: storeApi.fetchLoaderPackageFx,
});
sample({
  clock: [storeApi.fetchAppPackageFx.doneData, storeApi.fetchLoaderPackageFx.doneData],
  target: bleModel.packageInstallRequested,
});
sample({
  clock: [storeApi.fetchAppPackageFx.failData, storeApi.fetchLoaderPackageFx.failData],
  source: t,
  fn: fetchErrText,
  target: $imageErr,
});
sample({
  clock: [appInstallRequested, loaderInstallRequested],
  fn: () => "",
  target: $imageErr,
});
// a result belongs to the page it happened on
sample({
  clock: [appRequested, firmwareRequested],
  target: bleModel.installReset,
});

// ---- emoji packs: a shelf, and installing one over the same channel as an app ----
const emoji = shelf(storeApi.loadEmojiPacksFx, storeApi.loadEmojiPackFx);

export const $emojiPacks = emoji.$list;
export const $emojiPack = emoji.$one;
export const $emojiPacksLoading = storeApi.loadEmojiPacksFx.pending;
export const $emojiPackLoading = storeApi.loadEmojiPackFx.pending;
export const emojiPacksRequested = emoji.listRequested;
export const emojiPackRequested = emoji.oneRequested;
export const $emojiFetching = storeApi.fetchEmojiPackFx.pending;

/** The lowest App Loader stub the page's pack installs on: the record's, never below 15. */
export const $emojiMinStub = emoji.$one.map((rec) => Math.max(EMOJI_STUB, Number(rec?.stub) || 0));

/**
 * Why the connected watch can't take the page's pack, or false: not a Watch Pro 2 (`model` — the
 * Watch 3 Pro stub refuses the slot), figOS (`model` too), stock firmware (`stock`), or an App Loader
 * stub older than the pack needs (`stub`). Install is off; checkEmojiPack checks again.
 */
export const $emojiWrongWatch = combine(
  bleModel.$bleInfo,
  bleModel.$wp2,
  $emojiMinStub,
  (info, wp2, min): false | "model" | "stock" | "stub" => {
    if (!info) return false;
    if (watchDevice(info.name) !== DEFAULT_DEVICE || isFigos(wp2)) return "model";
    if (wp2 === "stock") return "stock";
    return wp2 && wp2.stub.version < min ? "stub" : false;
  },
);

export const emojiInstallRequested = createEvent();

sample({
  clock: emojiPackRequested,
  source: { info: bleModel.$bleInfo, wp2: bleModel.$wp2 },
  filter: ({ info, wp2 }) => Boolean(info) && !wp2,
  target: bleModel.wp2Requested,
});
sample({
  clock: emojiInstallRequested,
  source: { rec: emoji.$one, wrong: $emojiWrongWatch, info: bleModel.$bleInfo },
  filter: ({ rec, wrong, info }) => Boolean(rec?.file) && Boolean(info) && !wrong,
  fn: ({ rec }) => rec!,
  target: storeApi.fetchEmojiPackFx,
});
sample({
  clock: storeApi.fetchEmojiPackFx.done,
  source: $emojiMinStub,
  fn: (stub, { params, result }) => ({ data: result, name: String(params.name), stub }),
  target: bleModel.emojiInstallRequested,
});
sample({
  clock: storeApi.fetchEmojiPackFx.failData,
  source: t,
  fn: fetchErrText,
  target: $imageErr,
});
sample({
  clock: [emojiInstallRequested, emojiPackRequested],
  fn: () => "",
  target: $imageErr,
});
sample({
  clock: emojiPackRequested,
  target: bleModel.installReset,
});
