// A moderator links a face to the one it was copied from: the dialog behind "Link to original" on
// a face's page. The server checks the role and sets the credit (fmc_pocketbase forks.pb.js).
import { combine, createEvent, createStore, sample } from "effector";
import { reset } from "patronum";
import type { RecordModel } from "pocketbase";
import { authModel } from "$lib/modules/auth/model";
import { pbErrorMessage } from "$lib/shared/api";
import * as marketApi from "./market.api";
import { $items, $watchface, marketLoadRequested } from "./market.model";

const SHOWN = 20;

// ---- stores ----
export const $canLink = combine(
  $watchface,
  authModel.$user,
  (wf, user) => Boolean(wf?.published) && user?.role === "moderator",
);
/** The face being linked; null while the dialog is closed. */
export const $linking = createStore<RecordModel | null>(null);
export const $linkQuery = createStore("");
export const $linkPick = createStore<RecordModel | null>(null);
export const $linkErr = createStore("");
export const $linkPending = marketApi.linkOriginalFx.pending;
/** What the query finds — by any word of a name or author, or by a pasted link. The most words
 *  first, since a copy is often the original's name with one added; then the oldest, since of two
 *  copies the original is the one that was here before. */
export const $linkMatches = combine($items, $linking, $linkQuery, (items, linking, query) => {
  const id = query.match(/\/market\/(\w+)/)?.[1];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const score = (wf: RecordModel) => {
    if (id) return wf.id === id ? 1 : 0;
    const text = `${wf.name} ${wf.expand?.owner?.name ?? ""}`.toLowerCase();

    return words.length ? words.filter((w) => text.includes(w)).length : 1;
  };

  return items
    .filter((wf) => wf.owner && wf.id !== linking?.id)
    .map((wf) => ({ wf, score: score(wf) }))
    .filter((m) => m.score > 0)
    .toSorted((a, b) => b.score - a.score || a.wf.created.localeCompare(b.wf.created))
    .slice(0, SHOWN)
    .map((m) => m.wf);
});

// ---- events ----
export const linkOpened = createEvent<RecordModel>();
export const linkClosed = createEvent();
export const linkQuerySet = createEvent<string>();
export const linkPicked = createEvent<RecordModel>();
export const linkSubmitted = createEvent();
export const unlinkRequested = createEvent<RecordModel>();

// ---- business logic ----
sample({
  clock: linkOpened,
  target: $linking,
});
// a copy usually keeps the name, so that's the first thing to look for
sample({
  clock: linkOpened,
  fn: (wf) => wf.name,
  target: $linkQuery,
});
// the catalog to search: a face's page is a deep link and may have been opened without it
sample({
  clock: linkOpened,
  fn: () => {},
  target: marketLoadRequested,
});
reset({ clock: linkOpened, target: [$linkPick, $linkErr] });

sample({
  clock: linkQuerySet,
  target: $linkQuery,
});
// what's picked has to be on screen to be linked
reset({ clock: linkQuerySet, target: [$linkPick, $linkErr] });
sample({
  clock: linkPicked,
  target: $linkPick,
});

sample({
  clock: linkSubmitted,
  source: { wf: $linking, pick: $linkPick },
  filter: ({ wf, pick }) => Boolean(wf && pick),
  fn: ({ wf, pick }) => ({ id: wf!.id, original: pick!.id }),
  target: marketApi.linkOriginalFx,
});
sample({
  clock: unlinkRequested,
  fn: (wf) => ({ id: wf.id, original: "" }),
  target: marketApi.linkOriginalFx,
});
sample({
  clock: marketApi.linkOriginalFx.failData,
  fn: (e) => pbErrorMessage(e),
  target: $linkErr,
});
reset({ clock: [linkClosed, marketApi.linkOriginalFx.done], target: $linking });
