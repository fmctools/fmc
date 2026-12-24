import { faceBin } from "./proc-face";
// Which faces the watch has decides whether a flash is an append, a re-flash or the "watch is
// full" dialog. The watch here keeps its list by the stock firmware's rules (docs/faces.md in the
// companion app's repo): the answer comes only after the whole file, and 0a stands for any refusal.
import { expect, test } from "vitest";
import {
  capacityOf,
  NoFreeSlotError,
  Watch,
  WF_CAPACITY,
  WF_CAPACITY_PRO3,
} from "$lib/modules/device/lib/ble";
import { CMD, Codec, dialId, fromHex, UUID } from "$lib/modules/device/lib/ble-protocol";

const KEY = new Uint8Array(16).fill(7);
const ALBUM = 0xffffffff;
const PRO2 = "CMF Watch Pro 2-1A2B";
const PRO3 = "CMF Watch 3 Pro-9A9D";
const ID = dialId("rec1");
// A valid static face: the transfer boundary also checks the complete face format.
const BIN = faceBin([], [], { header: "T" });

async function stockWatch(name: string, faces: number[]) {
  const w = new Watch();
  const peer = new Codec();
  const fw = {
    faces: [...faces],
    /** init2's (old, new) pairs, one per file sent. */
    sent: [] as [number, number][],
    /** How many of the next files get lost on the way. */
    lossy: 0,
    /** How many of the next list requests come before the watch has loaded its list. */
    booting: 0,
    asked: 0,
    silent: false,
    /** Runs when a file is in, before the watch looks at its list. */
    onFile: () => {},
  };
  const limit = name === PRO3 ? 11 : 6;
  const special = name === PRO3 ? 0xfffffffd : ALBUM;

  await w.codec.setKey(KEY);
  await peer.setKey(KEY);
  w.name = name;
  w.capacity = capacityOf(name);

  // through the codec and onNotify, as the real one comes in
  const list = async (ids: number[]) => {
    const p = new Uint8Array(4 + ids.length * 4);

    p.set([1, 0, ids.length, name === PRO3 ? 14 : 7]);
    ids.forEach((id, i) => new DataView(p.buffer).setUint32(4 + i * 4, id, true));
    for (const f of await peer.encode(CMD.wfInstalled, p)) await w.onNotify(UUID.cmdRead, f);
  };
  const commit = (old: number, id: number) => {
    if (id && fw.faces.includes(id)) return false;
    if (old) {
      if (!fw.faces.includes(old)) return false;
      fw.faces = id ? fw.faces.map((x) => (x === old ? id : x)) : fw.faces.filter((x) => x !== old);
      return true;
    }
    if (fw.faces.filter((x) => x < special).length >= limit) return false;
    fw.faces.push(id);
    return true;
  };
  const real = w.waitFor.bind(w);

  w.waitFor = async (key, ms) =>
    key === CMD.wfInstalled ? real(key, fw.silent ? 1 : ms) : new Uint8Array([1]);
  w.send = async (cmd, p) => {
    if (cmd !== CMD.wfList) return;
    expect([...p!]).toEqual([0]); // a get: 01 would replace the watch's list
    fw.asked++;
    if (!fw.silent) setTimeout(() => list(fw.booting-- > 0 ? [] : fw.faces.slice(0, 10)));
  };
  w.sendData = async (cmd, p) => {
    if (cmd !== CMD.wfInit2Req) return;
    const dv = new DataView(p!.buffer, p!.byteOffset);
    const pair: [number, number] = [dv.getUint32(1, true), dv.getUint32(5, true)];

    fw.sent.push(pair);
    setTimeout(() => {
      fw.onFile();
      const ok = fw.lossy-- <= 0 && commit(...pair);

      void w.handlers.get(CMD.wfFinishAck1)?.(new Uint8Array([ok ? 1 : 0x0a]));
    });
  };
  return { w, fw };
}
async function announced(name: string, hex: string) {
  const { w } = await stockWatch(name, []);
  const peer = new Codec();

  await peer.setKey(KEY);
  for (const f of await peer.encode(CMD.wfInstalled, fromHex(hex)))
    await w.onNotify(UUID.cmdRead, f);
  return w;
}

test.each([
  // a055 payloads off real watches
  ["010006076b01000068010000450100003001000018010000ffffffff", 5],
  ["010607076b01000068010000450100003001000018010000ffffffff3d010000", 6],
  // the factory six: "6 of 7" in the header, and an append is refused
  ["01040607140100001201000013010000110100001501000018010000", 6],
  // side-loaded faces are listed like any other
  ["0101040745010000d03f5171dc9c4d3a41ee2f20", 4],
])("a055 %s has %i faces of 6", async (hex, used) => {
  const w = await announced(PRO2, hex);

  expect(w.slots).toEqual({ used, capacity: 6, cut: false });
  expect(w.installedWf).not.toContain(ALBUM);
});

test("ten entries on a Watch 3 Pro may not be all", async () => {
  const w = await announced(PRO3, "01000a0e" + "ffffffff" + "01000000".repeat(9));

  expect(w.slots).toEqual({ used: 9, capacity: 11, cut: true });
});

test("a factory Watch Pro 2 is full: the dialog opens before anything is sent", async () => {
  const { w, fw } = await stockWatch(PRO2, [276, 274, 275, 273, 277, 280]);

  await expect(w.uploadWatchface(BIN, undefined, "rec1")).rejects.toBeInstanceOf(NoFreeSlotError);
  expect(fw.sent).toEqual([]);
});

test("five faces and Album leave room for one", async () => {
  const { w, fw } = await stockWatch(PRO2, [1, 2, 3, 4, 5, ALBUM]);

  await w.uploadWatchface(BIN, undefined, "rec1");
  expect(fw.sent).toEqual([[0, ID]]);
  await expect(w.uploadWatchface(BIN, undefined, "rec2")).rejects.toBeInstanceOf(NoFreeSlotError);
  expect(fw.sent).toHaveLength(1);
});

test("a face taken off the watch since the last look is not counted", async () => {
  const { w, fw } = await stockWatch(PRO2, [1, 2, 3, 4, 5, 6]);

  await w.readDials();
  fw.faces.pop(); // on the watch, or in Nothing X
  await w.uploadWatchface(BIN, undefined, "rec1");
  expect(fw.faces).toEqual([1, 2, 3, 4, 5, ID]);
});

test("a lost transfer with room on the watch is an error, not the slot dialog (#143)", async () => {
  const { w, fw } = await stockWatch(PRO2, [1, 2]);

  fw.lossy = 1;
  const err = await w.uploadWatchface(BIN, undefined, "rec1").catch((e: Error) => e);

  expect(err).not.toBeInstanceOf(NoFreeSlotError);
  expect((err as Error).message).toMatch(/did not accept/);
  expect(fw.sent).toHaveLength(1);
});

test("a watch that filled up during the transfer opens the slot dialog", async () => {
  const { w, fw } = await stockWatch(PRO2, [1, 2, 3, 4, 5]);

  fw.onFile = () => void (fw.faces.length < 6 && fw.faces.push(6));
  await expect(w.uploadWatchface(BIN, undefined, "rec1")).rejects.toBeInstanceOf(NoFreeSlotError);
  expect(w.installedWf).toEqual([1, 2, 3, 4, 5, 6]);
});

test("the picked face is replaced; a refusal of that is an error, not the dialog again", async () => {
  const { w, fw } = await stockWatch(PRO2, [1, 2, 3, 4, 5, 6]);

  fw.lossy = 1;
  await expect(w.uploadWatchface(BIN, 4, "rec1")).rejects.toThrow(/did not accept/);
  await w.uploadWatchface(BIN, 4, "rec1");
  expect(fw.sent).toEqual([
    [4, ID],
    [4, ID],
  ]);
  expect(fw.faces).toEqual([1, 2, 3, ID, 5, 6]);
});

test("a picked face that has left the watch is an append", async () => {
  const { w, fw } = await stockWatch(PRO2, [1, 2, 3, 4, 5]);

  await w.uploadWatchface(BIN, 6, "rec1");
  expect(fw.sent).toEqual([[0, ID]]);
});

// The watch refuses old == new and an append of an id it has (#49): a delete (new = 0), then an
// append under the same id is what it takes.
test.each([undefined, ID])(
  "a re-flash on a full watch deletes, then appends (%s)",
  async (slot) => {
    const { w, fw } = await stockWatch(PRO2, [1, 2, 3, 4, 5, ID, ALBUM]);

    await w.uploadWatchface(BIN, slot, "rec1");
    expect(fw.sent).toEqual([
      [ID, 0],
      [0, ID],
    ]);
    expect(fw.faces).toEqual([1, 2, 3, 4, 5, ALBUM, ID]);
  },
);

test("a Watch 3 Pro takes eleven", async () => {
  const { w, fw } = await stockWatch(PRO3, [1, 2, 3, 4, 5, 6, 7, 8, 9]);

  await w.uploadWatchface(BIN, undefined, "rec1"); // the tenth
  await w.uploadWatchface(BIN, undefined, "rec2"); // the eleventh: the list is cut by now
  expect(fw.faces).toHaveLength(11);
  await expect(w.uploadWatchface(BIN, undefined, "rec3")).rejects.toBeInstanceOf(NoFreeSlotError);
  // past the end of what the watch lists, and still found
  await w.uploadWatchface(BIN, undefined, "rec2");
  expect(fw.faces.filter((x) => x === dialId("rec2"))).toHaveLength(1);
});

test("an empty list right after a boot is asked for again", async () => {
  const { w, fw } = await stockWatch(PRO2, [1, 2, 3]);

  fw.booting = 1;
  await w.readDials();
  expect(fw.asked).toBe(2);
  expect(w.installedWf).toEqual([1, 2, 3]);
});

test("a watch that doesn't answer is judged by its last list", async () => {
  const { w, fw } = await stockWatch(PRO2, [1, 2, 3, 4, 5, 6]);

  await w.readDials();
  fw.silent = true;
  await expect(w.uploadWatchface(BIN, undefined, "rec1")).rejects.toBeInstanceOf(NoFreeSlotError);
});

test("a Watch 3 Pro gets its own slot count, matched by the advertised name", () => {
  expect(capacityOf(PRO3)).toBe(WF_CAPACITY_PRO3);
  expect(capacityOf("CMF Watch Pro 3-1A2B")).toBe(WF_CAPACITY_PRO3);
  expect(capacityOf(PRO2)).toBe(WF_CAPACITY);
  expect(capacityOf(null)).toBe(WF_CAPACITY);
});
