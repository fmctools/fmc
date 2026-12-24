import { describe, expect, test } from "vitest";
import { allSettled, fork } from "effector";
import {
  $appsView,
  appsViewPatched,
  defaultAppsView,
  selectApps,
} from "../src/lib/modules/store/model/apps-view.model";
import { resolveCatalog } from "../src/lib/modules/store/lib/app-catalog";

const apps = [
  {
    id: "a",
    name: "Sky Hop",
    author: "Arnav",
    summary: "Jump between platforms",
    device: "watch_pro_2",
    created: "2026-11-01",
    downloads: 40,
  },
  {
    id: "b",
    name: "Storage",
    author: "Arnav Kumar",
    summary: "Files and space",
    device: "watch_3_pro",
    created: "2026-12-01",
    downloads: 20,
  },
  { id: "c", name: "Alarm", summary: "A legacy app", created: "2026-10-01" },
];
const ids = (view = defaultAppsView) => selectApps(apps, view).map((app) => app.id);

describe("Apps catalog browsing", () => {
  test("searches all terms across name, author and summary without changing source order", () => {
    expect(ids({ ...defaultAppsView, query: "  ARNAV space " })).toEqual(["b"]);
    expect(ids({ ...defaultAppsView, query: "platforms" })).toEqual(["a"]);
    expect(apps.map((app) => app.id)).toEqual(["a", "b", "c"]);
  });
  test("filters devices; an app that names none runs on every watch", () => {
    expect(ids({ ...defaultAppsView, device: "watch_pro_2" })).toEqual(["a", "c"]);
    expect(ids({ ...defaultAppsView, device: "watch_3_pro" })).toEqual(["b", "c"]);
    expect(ids({ ...defaultAppsView, device: "watch_3_pro", query: "sky" })).toEqual([]);
  });
  test("a figOS watch sees figOS apps only, any other watch none of them", () => {
    const shelf = [...apps, { id: "f", name: "Tally", device: "figos", created: "2026-12-10" }];
    const pick = (watch: "figos" | "other" | null, patch: Partial<typeof defaultAppsView> = {}) =>
      selectApps(shelf, { ...defaultAppsView, ...patch }, watch).map((app) => app.id);

    expect(pick("figos")).toEqual(["f"]);
    // the device filter doesn't reach past what the watch takes
    expect(pick("figos", { device: "watch_pro_2" })).toEqual(["f"]);
    expect(pick("other")).toEqual(["b", "a", "c"]);
    expect(pick("other", { os: "figos" })).toEqual([]);
    // no watch: figOS apps under their own filter only
    expect(pick(null)).toEqual(["b", "a", "c"]);
    expect(pick(null, { os: "figos" })).toEqual(["f"]);
  });
  test("orders newest, downloads and names, including missing download counts", () => {
    expect(ids()).toEqual(["b", "a", "c"]);
    expect(ids({ ...defaultAppsView, sort: "downloads" })).toEqual(["a", "b", "c"]);
    expect(ids({ ...defaultAppsView, sort: "name" })).toEqual(["c", "a", "b"]);
  });
  test("filters by category and companion kind, from the listing's own lines first", () => {
    const shelf = [
      {
        id: "a",
        name: "Sky Hop",
        summary: "Arcade",
        description: "Requirements: the patched firmware.",
      },
      {
        id: "b",
        name: "Metrolist",
        summary: "Music",
        description: "Needs the Metrolist app on the phone.",
      },
      {
        id: "c",
        name: "Calendar",
        summary: "Events",
        description: "Category: Productivity & Utilities\nCompanion: FMC Companion",
      },
    ];
    const pick = (patch: Partial<typeof defaultAppsView>) =>
      selectApps(shelf, { ...defaultAppsView, ...patch }).map((app) => app.id);

    // the curated table knows the two apps it lists, the author's own lines win for the third
    expect(pick({ category: "games" })).toEqual(["a"]);
    expect(pick({ category: "media-audio" })).toEqual(["b"]);
    expect(pick({ category: "productivity-utilities" })).toEqual(["c"]);
    expect(pick({ companion: "fmc-companion" })).toEqual(["c"]);
    expect(pick({ companion: "companion-needed" })).toEqual(["b"]);
    expect(pick({ companion: "standalone" })).toEqual(["a"]);
    expect(pick({ category: "games", companion: "companion-needed" })).toEqual([]);
  });
  test("turning the crown doesn't make an app navigation", () => {
    const category = (summary: string, slug = "made-up") =>
      resolveCatalog({ slug, summary }).category;

    expect(category("Turn the crown to set the timer")).toBe("productivity-utilities");
    expect(category("Turn-by-turn directions from your phone")).toBe("navigation-transit");
    expect(category("Turn the crown to flip through the chords, then play", "guitar-chords")).toBe(
      "media-audio",
    );
  });

  test("links a needed companion to its home, from the table or the author's line", () => {
    // the curated table knows where Metrolist's phone half lives
    expect(resolveCatalog({ name: "Metrolist" }).companionUrl).toBe(
      "https://github.com/krtkygpta/metrolist",
    );
    // an author's own line wins, and only a needed companion gets a link
    expect(
      resolveCatalog({
        name: "Some App",
        description:
          "Companion: Companion Needed\nCompanion link: https://github.com/me/companion-app",
      }).companionUrl,
    ).toBe("https://github.com/me/companion-app");
    expect(
      resolveCatalog({
        name: "Some App",
        description: "Companion: Standalone\nCompanion link: https://github.com/me/other",
      }).companionUrl,
    ).toBeUndefined();
  });
  test("preserves scroll for navigation and resets it only when selection changes", async () => {
    const scope = fork();

    await allSettled(appsViewPatched, {
      scope,
      params: { query: "sky", sort: "name", device: "watch_pro_2" },
    });
    await allSettled(appsViewPatched, { scope, params: { scrollTop: 600 } });
    await allSettled(appsViewPatched, { scope, params: { query: "sky" } });
    expect(scope.getState($appsView)).toEqual({
      query: "sky",
      sort: "name",
      device: "watch_pro_2",
      os: "",
      category: "",
      companion: "",
      scrollTop: 600,
    });
    await allSettled(appsViewPatched, { scope, params: { device: "watch_3_pro" } });
    expect(scope.getState($appsView).scrollTop).toBe(0);
    await allSettled(appsViewPatched, { scope, params: { scrollTop: 600 } });
    await allSettled(appsViewPatched, { scope, params: { category: "games" } });
    expect(scope.getState($appsView).scrollTop).toBe(0);
    await allSettled(appsViewPatched, { scope, params: { scrollTop: 600 } });
    await allSettled(appsViewPatched, { scope, params: { companion: "standalone" } });
    expect(scope.getState($appsView).scrollTop).toBe(0);
  });
});
