import { createEvent, createStore } from "effector";
import { resolveCatalog, type AppCategory, type AppCompanion } from "../lib/app-catalog";

export type AppSort = "new" | "downloads" | "name";
export interface AppsView {
  query: string;
  sort: AppSort;
  device: string;
  /** "" is the stock firmware (and the patched one); `figos` shows figOS apps, and nothing else */
  os: string;
  /** "" is every category; otherwise one of APP_CATEGORIES */
  category: AppCategory | "";
  /** "" is any companion kind; otherwise one of APP_COMPANIONS */
  companion: AppCompanion | "";
  scrollTop: number;
}
export const defaultAppsView: AppsView = {
  query: "",
  sort: "new",
  device: "",
  os: "",
  category: "",
  companion: "",
  scrollTop: 0,
};
export const appsViewPatched = createEvent<Partial<AppsView>>();
// Session state stays separate from watchfaces and survives list/detail navigation.
export const $appsView = createStore<AppsView>(defaultAppsView).on(
  appsViewPatched,
  (view, patch) => {
    const next = { ...view, ...patch };

    if (
      next.query !== view.query ||
      next.sort !== view.sort ||
      next.device !== view.device ||
      next.os !== view.os ||
      next.category !== view.category ||
      next.companion !== view.companion
    ) {
      next.scrollTop = 0;
    }
    return next;
  },
);

interface AppListing {
  id: string;
  name?: string;
  summary?: string;
  author?: string;
  device?: string;
  created?: string;
  downloads?: number;
  slug?: string;
  description?: string;
}
/** What the connected watch takes: figOS apps only (`figos`), or anything but them (`other`). */
export type WatchShelf = "figos" | "other";
/** A listing's `device` for a figOS app (figos.ts FIGOS_DEVICE; the publish hook sets it for kind 3). */
const FIGOS = "figos";

/**
 * The listings to show. `watch` is what the connected watch takes; with none (null) figOS apps show
 * only under the `figos` OS filter, which then shows nothing else.
 */
export function selectApps<T extends AppListing>(
  apps: readonly T[],
  view: AppsView,
  watch: WatchShelf | null = null,
): T[] {
  const figosShelf = watch === "figos" || (watch === null && view.os === FIGOS);
  const terms = view.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);

  return apps
    .filter((app) => {
      const text = [app.name, app.author, app.summary]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();

      // an app's `device` comes from its package (the store's publish hook): unset runs on every watch,
      // unlike a face, where unset means the Watch Pro 2 (matchesDevice)
      if ((app.device === FIGOS) !== figosShelf) return false;
      // the figOS filter on a watch that doesn't run figOS: nothing for it
      if (!figosShelf && view.os === FIGOS) return false;
      if (!figosShelf && view.device && app.device && app.device !== view.device) return false;
      if (!terms.every((term) => text.includes(term))) return false;

      const catalog = resolveCatalog(app);

      if (view.category && catalog.category !== view.category) return false;
      if (view.companion && catalog.companion !== view.companion) return false;
      return true;
    })
    .sort((a, b) => {
      const order =
        view.sort === "downloads"
          ? (b.downloads || 0) - (a.downloads || 0)
          : view.sort === "name"
            ? 0
            : (b.created || "").localeCompare(a.created || "");

      return order || (a.name || "").localeCompare(b.name || "") || a.id.localeCompare(b.id);
    });
}
