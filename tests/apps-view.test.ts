import { describe, expect, test } from "vitest";
import { allSettled, fork } from "effector";
import {
  $appsView,
  appsViewPatched,
  defaultAppsView,
  selectApps,
} from "../src/lib/modules/store/model/apps-view.model";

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
  test("filters devices and keeps legacy records under WP2", () => {
    expect(ids({ ...defaultAppsView, device: "watch_pro_2" })).toEqual(["a", "c"]);
    expect(ids({ ...defaultAppsView, device: "watch_3_pro" })).toEqual(["b"]);
    expect(ids({ ...defaultAppsView, device: "watch_3_pro", query: "sky" })).toEqual([]);
  });
  test("orders newest, downloads and names, including missing download counts", () => {
    expect(ids()).toEqual(["b", "a", "c"]);
    expect(ids({ ...defaultAppsView, sort: "downloads" })).toEqual(["a", "b", "c"]);
    expect(ids({ ...defaultAppsView, sort: "name" })).toEqual(["c", "a", "b"]);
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
      scrollTop: 600,
    });
    await allSettled(appsViewPatched, { scope, params: { device: "watch_3_pro" } });
    expect(scope.getState($appsView).scrollTop).toBe(0);
  });
});
