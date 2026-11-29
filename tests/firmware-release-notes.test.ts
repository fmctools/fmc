// The firmware page's What's new: the record's changelog as FMC Companion reads it.
import { expect, test } from "vitest";
import { releaseNotes } from "$lib/modules/store/lib/firmware";

test("the patched firmware's entries are titled by stub, the loader's by version", () => {
  expect(
    releaseNotes([
      { version: "1.0.0.73-wp2.13", stub: 10, notes: "- Columns." },
      { version: "2026-11-23-cccaf79", notes: "- Icons." },
    ]),
  ).toEqual([
    { title: "Stub 10", notes: "- Columns." },
    { title: "2026-11-23-cccaf79", notes: "- Icons." },
  ]);
});

test("no list, or entries without notes, read as nothing", () => {
  expect(releaseNotes(null)).toEqual([]);
  expect(releaseNotes("x")).toEqual([]);
  expect(releaseNotes([{ version: "v", notes: " " }, null, { version: "w" }])).toEqual([]);
});
