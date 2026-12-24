// Which watch a firmware record is for decides whether FMC offers to flash it. The Watch Pro 2 and
// the Watch 3 Pro have a known board, so their images get Install; a watch with no known board
// (the original Watch Pro) is a download with a red plate and no Install button, and the model
// drops a flash of it even if something fires the event — the board check in ota-image.ts is only
// the second line. With no stub in a stock image, no badge claims it's there.
import { test, expect, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import type { RecordModel } from "pocketbase";
import { allSettled, createWatch, fork } from "effector";
import { bleModel } from "$lib/modules/device/model";
import { storeModel } from "$lib/modules/store/model";
import * as storeApi from "$lib/modules/store/model/store.api";
import { FirmwarePage, FirmwaresPage } from "$lib/modules/store/pages";

// the name the next connection advertises — a test switches it to put another watch on the line
const advert = vi.hoisted(() => ({ name: "CMF Watch Pro 2-9A9D" }));

vi.mock("$lib/modules/device/lib/ble", async (importOriginal) => {
  class Watch {
    serial = null;
    battery = 80;
    name = advert.name;
    onDials = () => {};
    async connect() {
      return { name: this.name, battery: this.battery, firmware: null, serial: null };
    }
    async readWp2() {
      return null; // a stock watch doesn't answer
    }
    async readDials() {}
  }

  return { ...(await importOriginal<object>()), Watch };
});

const fw = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, name: id, image: `${id}.bin`, ...extra }) as unknown as RecordModel;
const w3p = fw("w3p", { kind: "stock", version: "1.0.1.77", device: "watch_3_pro" });
const wp2Stock = fw("wp2", { kind: "stock", version: "1.0.0.73", device: "watch_pro_2" });
const patched = fw("patched", { kind: "patched", stub: 3 });
const wp1 = fw("wp1", { kind: "stock", version: "1.0.0.1", device: "watch_pro" });

storeApi.loadFirmwaresFx.use(() => [w3p, wp2Stock, wp1]);
storeApi.loadFirmwareFx.use((id) => [w3p, wp2Stock, wp1].find((r) => r.id === id)!);

const connect = async () => {
  bleModel.connectRequested();
  await vi.waitFor(() => expect(bleModel.$bleInfo.getState()).not.toBeNull());
};

test("the shelf says which watch each image is for", async () => {
  const screen = await render(FirmwaresPage);

  await expect.element(screen.getByText("Watch 3 Pro", { exact: true })).toBeInTheDocument();
  await expect.element(screen.getByText("Watch Pro 2", { exact: true })).toBeInTheDocument();
  expect(screen.container.textContent).not.toMatch(/coming soon/i);
});

test("an image for a watch with no known board is a download: a red plate, no Install", async () => {
  await connect();
  const screen = await render(FirmwarePage, { id: "wp1" });

  await expect.element(screen.getByText(/Only for the CMF Watch Pro\./)).toBeInTheDocument();
  await expect.element(screen.getByRole("button", { name: "Download" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Install" }).elements()).toHaveLength(0);
  expect(screen.getByRole("button", { name: "Connect" }).elements()).toHaveLength(0);
});

test("a stock Watch Pro 2 image has Install behind the tick", async () => {
  await connect();
  const screen = await render(FirmwarePage, { id: "wp2" });
  const install = screen.getByRole("button", { name: "Install" });

  await expect.element(install).toBeDisabled();
  await screen.getByText("I accept the risk").click();
  await expect.element(install).toBeEnabled();
  expect(screen.container.textContent).not.toMatch(/Only for the/);
});

test("the model fetches an image for flashing only for a watch with a known board", async () => {
  const fetched: string[] = [];
  const flash = (rec: RecordModel) =>
    fork({
      values: [
        [storeModel.$firmware, rec],
        [storeModel.$riskAccepted, true],
      ],
      handlers: [
        [
          storeApi.fetchFirmwareImageFx,
          ({ rec }: storeApi.ImageFetch) => (fetched.push(rec.id), new Uint8Array(0)),
        ],
      ],
    });

  await allSettled(storeModel.flashRequested, { scope: flash(wp1) });
  await allSettled(storeModel.loaderInstallRequested, { scope: flash({ ...wp1, kind: "loader" }) });
  expect(fetched).toEqual([]);
  await allSettled(storeModel.flashRequested, { scope: flash(w3p) });
  expect(fetched).toEqual(["w3p"]);
  fetched.length = 0;

  const scope = flash(wp2Stock);
  const handed: unknown[] = [];

  createWatch({ unit: bleModel.firmwareFlashRequested, fn: (f) => handed.push(f.device), scope });
  await allSettled(storeModel.flashRequested, { scope });
  expect(fetched).toEqual(["wp2"]);
  // the record's device goes along, so the board gate can hold the image to it
  expect(handed).toEqual(["watch_pro_2"]);
});

test("no Installed/Update badge for a stock image or an unflashable watch's", () => {
  const scope = fork({
    values: [
      [bleModel.$wp2, { stub: { version: 3, abiMinor: 0, model: 1 }, loader: null, apps: {} }],
      [storeModel.$firmwares, [wp2Stock, { ...wp1, stub: 4 }, patched]],
    ],
  });

  expect(scope.getState(storeModel.$firmwaresOnWatch)).toEqual({
    wp2: null,
    wp1: null,
    patched: "installed",
  });
});

test("the page knows when the connected watch isn't the record's", () => {
  const wrong = (rec: RecordModel | null, name: string | null) =>
    fork({
      values: [
        [storeModel.$firmware, rec],
        [
          bleModel.$bleInfo,
          name === null ? null : { name, battery: 80, firmware: null, serial: null },
        ],
      ],
    }).getState(storeModel.$wrongWatch);

  expect(wrong(wp2Stock, "CMF Watch Pro 2-9A9D")).toBe(false);
  expect(wrong({ ...wp2Stock, device: "" }, "CMF Watch Pro 2-9A9D")).toBe(false);
  expect(wrong(w3p, "CMF Watch 3 Pro-1B2C")).toBe(false);
  expect(wrong(wp2Stock, "CMF Watch Pro 3-1B2C")).toBe(true);
  expect(wrong(wp2Stock, "CMF Watch 3 Pro-1B2C")).toBe(true);
  expect(wrong(w3p, "CMF Watch Pro 2-9A9D")).toBe(true);
  expect(wrong(wp2Stock, "Some Band-0001")).toBe(true);
  expect(wrong(wp2Stock, null)).toBe(false); // nothing connected: nothing to say yet
});

// last: it leaves a Watch Pro 3 connected
test("a Watch Pro 3 on a Watch Pro 2 image: an error, Download only", async () => {
  advert.name = "CMF Watch Pro 3-1B2C";
  bleModel.connectRequested();
  await vi.waitFor(() => expect(bleModel.$bleInfo.getState()?.name).toBe(advert.name));
  const screen = await render(FirmwarePage, { id: "wp2" });

  await expect
    .element(screen.getByText(/connected watch is “CMF Watch Pro 3-1B2C”[\s\S]*CMF Watch Pro 2/))
    .toBeInTheDocument();
  await screen.getByText("I accept the risk").click();
  await expect.element(screen.getByRole("button", { name: "Download" })).toBeEnabled();
  await expect.element(screen.getByRole("button", { name: "Install" })).toBeDisabled();
});
