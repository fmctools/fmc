import { expect, test, vi } from "vitest";
import { Watch } from "$lib/modules/device/lib/ble";
import { dialId } from "$lib/modules/device/lib/ble-protocol";
import { MODEL_WP2, type Wp2State } from "$lib/modules/device/lib/wp2";
import { faceBin, imageNode, procNode, squares } from "./proc-face";

const transfer = new Error("transfer reached");
const animation = () => faceBin([procNode({ type: 5, images: [0, 1] })], squares(2));

function watch(version: number | null = null, name: string | null = "CMF Watch Pro 2-1A2B") {
  const w = new Watch();

  w.name = name;
  w.readWp2 = vi.fn(
    async (): Promise<Wp2State | null> =>
      version === null
        ? null
        : {
            stub: { version, abiMinor: 3, model: MODEL_WP2 },
            loader: null,
            apps: {},
          },
  );
  w.waitFor = vi.fn(async () => new Uint8Array([1]));
  w.send = vi.fn(async () => {
    throw transfer;
  });
  w.sendData = vi.fn(async () => {
    throw transfer;
  });
  return w;
}
function untouched(w: Watch) {
  expect(w.send).not.toHaveBeenCalled();
  expect(w.sendData).not.toHaveBeenCalled();
}

test.each([4, 5, 6, 7])(
  "WP2 stock rejects image-backed widget type %s before transfer",
  async (type) => {
    const w = watch();

    await expect(
      w.uploadWatchface(faceBin([procNode({ type, images: [0, 1] })], squares(2))),
    ).rejects.toThrow(/Nothing was sent/);
    untouched(w);
  },
);
test.each([1, 11])("WP2 stub %s cannot install unsupported animation", async (version) => {
  const w = watch(version);

  await expect(w.uploadWatchface(animation())).rejects.toThrow(/widget \(type 5\)/);
  untouched(w);
});
test("an unavailable capability probe fails closed", async () => {
  const w = watch();

  w.readWp2 = vi.fn(async () => {
    throw new Error("disconnected");
  });
  await expect(w.uploadWatchface(animation())).rejects.toThrow(/Nothing was sent/);
  untouched(w);
});
test("rejecting an incompatible replacement cannot delete the installed copy", async () => {
  const w = watch();

  w.reportedWf = [dialId("Synthetic")];
  w.mergeDials();
  await expect(w.uploadWatchface(animation())).rejects.toThrow(/Nothing was sent/);
  untouched(w);
});
test("verified WP2 stub 12 permits the supported animation", async () => {
  const w = watch(12);

  await expect(w.uploadWatchface(animation())).rejects.toBe(transfer);
  expect(w.readWp2).toHaveBeenCalledOnce();
});
test("WP3 stock permits its native animation without probing a stub", async () => {
  const w = watch(null, "CMF Watch 3 Pro-1A2B");

  await expect(w.uploadWatchface(animation())).rejects.toBe(transfer);
  expect(w.readWp2).not.toHaveBeenCalled();
});
test("stock WP2 multi-image value widgets stay installable without a probe", async () => {
  const w = watch();

  await expect(w.uploadWatchface(faceBin([imageNode([0, 1, 2], 1)], squares(3)))).rejects.toBe(
    transfer,
  );
  expect(w.readWp2).not.toHaveBeenCalled();
});
test.each([0, 1, 2, 3, 4])("stock WP2 safe widget type %s remains installable", async (type) => {
  const w = watch();

  await expect(w.uploadWatchface(faceBin([procNode({ type })]))).rejects.toBe(transfer);
  expect(w.readWp2).not.toHaveBeenCalled();
});
test("an unknown watch model cannot claim patched WP2 support", async () => {
  const w = watch(12, null);

  await expect(w.uploadWatchface(animation())).rejects.toThrow(/Nothing was sent/);
  expect(w.readWp2).not.toHaveBeenCalled();
  untouched(w);
});
test("unknown widgets are refused even on patched firmware", async () => {
  const w = watch(12);

  await expect(w.uploadWatchface(faceBin([procNode({ type: 8 })]))).rejects.toThrow(
    /widget of type 8/,
  );
  untouched(w);
});
test("malformed faces are refused before transfer", async () => {
  const w = watch();
  const bin = faceBin([]);

  bin[40] = 255;
  bin[41] = 255;
  await expect(w.uploadWatchface(bin)).rejects.toThrow();
  untouched(w);
});
