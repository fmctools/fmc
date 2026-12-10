import { beforeEach, expect, test } from "vitest";
import { render } from "vitest-browser-svelte";
import type { RecordModel } from "pocketbase";
import AppsPage from "$lib/modules/store/pages/apps.svelte";
import { storeModel } from "$lib/modules/store/model";
import { loadAppsFx } from "$lib/modules/store/model/store.api";
import { defaultAppsView } from "$lib/modules/store/model/apps-view.model";

const records: RecordModel[] = [
  {
    collectionId: "apps",
    collectionName: "apps",
    id: "wp2",
    name: "Sky Hop",
    author: "Example",
    summary: "Jump between platforms",
    device: "watch_pro_2",
    created: "2026-11-01",
    downloads: 30,
  },
  {
    collectionId: "apps",
    collectionName: "apps",
    id: "wp3",
    name: "Storage",
    author: "Example",
    summary: "Files and space",
    device: "watch_3_pro",
    created: "2026-12-01",
    downloads: 10,
  },
];

loadAppsFx.use(() => records);
beforeEach(() => storeModel.appsViewPatched(defaultAppsView));

test("search matches author and summary and clears an empty result", async () => {
  const screen = await render(AppsPage);
  const search = screen.getByRole("textbox", { name: "Search apps" });

  await search.fill("example space");
  await expect.element(screen.getByRole("link", { name: /Storage/ })).toBeInTheDocument();
  await expect.element(screen.getByRole("link", { name: /Sky Hop/ })).not.toBeInTheDocument();
  await search.fill("no-such-app");
  await expect.element(screen.getByRole("status")).toHaveTextContent("No matching apps.");
  await screen.getByRole("button", { name: "Clear filters" }).click();
  await expect.element(search).toHaveValue("");
  await expect.element(screen.getByRole("link", { name: /Sky Hop/ })).toBeInTheDocument();
});

test("device and sort menus expose selected radio states", async () => {
  const screen = await render(AppsPage);
  const filters = screen.getByRole("button", { name: "Filters", exact: true });

  await filters.click();
  await screen.getByRole("menuitem", { name: /^Device/ }).click();
  await screen.getByRole("menuitemradio", { name: "CMF Watch 3 Pro", exact: true }).click();
  await expect.element(screen.getByRole("link", { name: /Storage/ })).toBeInTheDocument();
  await expect.element(screen.getByRole("link", { name: /Sky Hop/ })).not.toBeInTheDocument();
  await filters.click();
  await screen.getByRole("menuitem", { name: /^Device/ }).click();
  await expect
    .element(screen.getByRole("menuitemradio", { name: "CMF Watch 3 Pro", exact: true }))
    .toHaveAttribute("aria-checked", "true");
  await screen.getByRole("menuitemradio", { name: "All devices", exact: true }).click();
  await filters.click();
  await screen.getByRole("menuitem", { name: /^Sort/ }).click();
  await screen.getByRole("menuitemradio", { name: "Most downloaded", exact: true }).click();
  await expect
    .poll(() =>
      [...screen.container.querySelectorAll("a.row[href^='/apps/'] .title")].map(
        (el) => el.textContent,
      ),
    )
    .toEqual(["Sky Hop", "Storage"]);
});

test("a new list mount retains the browsing selection", async () => {
  storeModel.appsViewPatched({
    query: "space",
    device: "watch_3_pro",
    sort: "name",
    category: "",
    companion: "",
  });
  const screen = await render(AppsPage);

  await expect.element(screen.getByRole("textbox", { name: "Search apps" })).toHaveValue("space");
  await expect.element(screen.getByRole("link", { name: /Storage/ })).toBeInTheDocument();
  await screen.getByRole("button", { name: "Filters", exact: true }).click();
  await screen.getByRole("menuitem", { name: /^Sort/ }).click();
  await expect
    .element(screen.getByRole("menuitemradio", { name: "Name A–Z", exact: true }))
    .toHaveAttribute("aria-checked", "true");
});
