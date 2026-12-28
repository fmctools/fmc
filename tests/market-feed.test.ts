import { expect, test } from "vitest";
import type { RecordModel } from "pocketbase";
import { collapseCreatorBursts } from "$lib/modules/market/lib/feed";

const wf = (id: string, owner: string, created: string) =>
  ({ id, owner, created }) as unknown as RecordModel;

test("collapses 4+ consecutive uploads from the same creator within 1h", () => {
  const input = [
    wf("a1", "alice", "2026-12-28 12:00:00.000Z"),
    wf("a2", "alice", "2026-12-28 11:40:00.000Z"),
    wf("a3", "alice", "2026-12-28 11:10:00.000Z"),
    wf("a4", "alice", "2026-12-28 10:20:00.000Z"), // 50m before a3 -> same burst
    wf("b1", "bob", "2026-12-28 10:15:00.000Z"),
  ];

  const { items, moreByOwner } = collapseCreatorBursts(input);

  expect(items.map((x) => x.id)).toEqual(["a1", "b1"]);
  expect(moreByOwner.get("a1")).toBe(3);
  expect(moreByOwner.get("b1")).toBeUndefined();
});

test("keeps up to 3 consecutive uploads uncollapsed by default", () => {
  const input = [
    wf("a1", "alice", "2026-12-28 12:00:00.000Z"),
    wf("a2", "alice", "2026-12-28 11:55:00.000Z"),
    wf("a3", "alice", "2026-12-28 11:50:00.000Z"),
    wf("b1", "bob", "2026-12-28 11:45:00.000Z"),
  ];

  const { items, moreByOwner } = collapseCreatorBursts(input);

  expect(items.map((x) => x.id)).toEqual(["a1", "a2", "a3", "b1"]);
  expect(moreByOwner.size).toBe(0);
});

test("respects custom minBurst and windowMs thresholds", () => {
  const input = [
    wf("a1", "alice", "2026-12-28 12:00:00.000Z"),
    wf("a2", "alice", "2026-12-28 11:55:00.000Z"),
  ];

  const { items, moreByOwner } = collapseCreatorBursts(input, { minBurst: 2 });

  expect(items.map((x) => x.id)).toEqual(["a1"]);
  expect(moreByOwner.get("a1")).toBe(1);
});

test("breaks the burst when another creator posts in between or gap exceeds 1h", () => {
  const input = [
    wf("a1", "alice", "2026-12-28 15:00:00.000Z"),
    wf("a2", "alice", "2026-12-28 12:00:00.000Z"), // >1h gap
    wf("b1", "bob", "2026-12-28 11:50:00.000Z"),
    wf("a3", "alice", "2026-12-28 11:40:00.000Z"),
    wf("a4", "alice", "2026-12-28 11:30:00.000Z"),
    wf("a5", "alice", "2026-12-28 11:20:00.000Z"),
    wf("a6", "alice", "2026-12-28 11:10:00.000Z"),
  ];

  const { items, moreByOwner } = collapseCreatorBursts(input);

  expect(items.map((x) => x.id)).toEqual(["a1", "a2", "b1", "a3"]);
  expect(moreByOwner.get("a3")).toBe(3);
  expect(moreByOwner.get("a1")).toBeUndefined();
});

test("does not collapse items without an owner", () => {
  const input = [
    wf("x1", "", "2026-12-28 12:00:00.000Z"),
    wf("x2", "", "2026-12-28 11:55:00.000Z"),
    wf("x3", "", "2026-12-28 11:50:00.000Z"),
    wf("x4", "", "2026-12-28 11:45:00.000Z"),
  ];
  const { items, moreByOwner } = collapseCreatorBursts(input);

  expect(items.map((x) => x.id)).toEqual(["x1", "x2", "x3", "x4"]);
  expect(moreByOwner.size).toBe(0);
});
