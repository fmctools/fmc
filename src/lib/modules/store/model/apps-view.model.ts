import { createEvent, createStore } from "effector";
import { matchesDevice } from "$lib/modules/market/lib/devices";

export type AppSort = "new" | "downloads" | "name";
export interface AppsView {
  query: string;
  sort: AppSort;
  device: string;
  scrollTop: number;
}
export const defaultAppsView: AppsView = { query: "", sort: "new", device: "", scrollTop: 0 };
export const appsViewPatched = createEvent<Partial<AppsView>>();
// Session state stays separate from watchfaces and survives list/detail navigation.
export const $appsView = createStore<AppsView>(defaultAppsView).on(
  appsViewPatched,
  (view, patch) => {
    const next = { ...view, ...patch };

    if (next.query !== view.query || next.sort !== view.sort || next.device !== view.device) {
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
}
export function selectApps<T extends AppListing>(apps: readonly T[], view: AppsView): T[] {
  const terms = view.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);

  return apps
    .filter((app) => {
      const text = [app.name, app.author, app.summary]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();

      return matchesDevice(app.device, view.device) && terms.every((term) => text.includes(term));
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
