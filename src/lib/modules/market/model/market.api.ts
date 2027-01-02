// Marketplace: PocketBase API effects.
import { createEffect } from "effector";
import type { RecordModel } from "pocketbase";
import { pb } from "$lib/shared/api";

const MAX_BIN = 2097152; // .bin limit, duplicated in the PB schema (fmc_pocketbase 1755500000_bin_limit_2mb.js)

// the author, for a fork the original face and its author (market/lib/forks), and whoever had a
// suggestion accepted into the face
const EXPAND = "owner,forked_from,forked_author,contributors";

// requestKey: null on the lists that load side by side — the SDK cancels an earlier request to the
// same path whatever its filter, so the inbox or "Mine" would leave the shelf empty
export const loadMarketFx = createEffect(async () => {
  // ponytail: full list, not paginated — catalog + user publishes are a couple hundred
  // records, cheap to fetch whole. getList(1, 50, ...) silently hid everything past the
  // 50 newest (e.g. Creative__312__Disc, ranked #67 by -created) — switch to real
  // pagination if this grows into the thousands.
  const [items, likes] = await Promise.all([
    pb.collection("watchfaces").getFullList({
      sort: "-created",
      expand: EXPAND,
      filter: "published = true",
      requestKey: null,
    }),
    pb.collection("likes").getFullList(),
  ]);

  return { items, likes };
});

// public creator profile: the user record + everything they published. Likes come along so
// the grid can show counts without depending on a prior /market visit.
export const loadProfileFx = createEffect(async (userId: string) => {
  const [user, items, likes] = await Promise.all([
    pb.collection("users").getOne(userId),
    pb.collection("watchfaces").getFullList({
      sort: "-created",
      expand: EXPAND,
      filter: `owner = '${userId}' && published = true`,
    }),
    pb.collection("likes").getFullList(),
  ]);

  return { user, items, likes };
});

// the showcase page (/market/[id]) is a deep link: it can be opened without the catalog ever
// having been fetched, so it asks for its one record — plus that record's likes, which the
// model folds into the shared $likes list
export const loadWatchfaceFx = createEffect(async (id: string) => {
  const [wf, likes] = await Promise.all([
    pb.collection("watchfaces").getOne(id, { expand: EXPAND }),
    pb.collection("likes").getFullList({ filter: `watchface = '${id}'` }),
  ]);

  return { wf, likes };
});

export const loadMyFx = createEffect((userId: string) =>
  pb
    .collection("watchfaces")
    .getFullList({ sort: "-updated", expand: EXPAND, filter: `owner = '${userId}'` }),
);

// forks other people offered as the next version of this user's faces, the longest-waiting first
export const loadSuggestionsFx = createEffect((userId: string) =>
  pb.collection("watchfaces").getFullList({
    sort: "updated",
    expand: EXPAND,
    filter: `suggestion = 'pending' && forked_author = '${userId}' && forked_from != ''`,
    requestKey: null,
  }),
);

export interface SuggestionAnswer {
  wf: RecordModel;
  answer: "accept" | "decline";
}

// `bin` names the file the author looked at: the server refuses to accept a newer one unseen
export const answerSuggestionFx = createEffect(({ wf, answer }: SuggestionAnswer) =>
  pb.send(`/api/wf/${wf.id}/suggestion/${answer}`, { method: "POST", body: { bin: wf.bin } }),
);

// a moderator's link from a copy to what it was copied from; "" takes it off. Hands back the face
// as it reads now
export const linkOriginalFx = createEffect(
  async ({ id, original }: { id: string; original: string }) => {
    await pb.send(`/api/wf/${id}/original`, { method: "POST", body: { original } });
    return pb.collection("watchfaces").getOne(id, { expand: EXPAND });
  },
);

// mineId — id of the caller's existing like, resolved by the model from $likes (attach())
export const toggleLikeFx = createEffect(
  async ({ wf, userId, mineId }: { wf: RecordModel; userId: string; mineId?: string }) => {
    if (mineId) await pb.collection("likes").delete(mineId);
    else await pb.collection("likes").create({ user: userId, watchface: wf.id });
    return pb.collection("likes").getFullList();
  },
);

export const removeFx = createEffect((wf: RecordModel) =>
  pb.collection("watchfaces").delete(wf.id),
);

export interface SavePayload {
  name: string;
  description?: string;
  // which watch the face was made for — see market/lib/devices. Undefined leaves whatever the
  // record already has: a draft save from the editor never asks, so it must not clear it.
  device?: string;
  ownerId: string;
  bin: Uint8Array;
  preview: Blob;
  published: boolean;
  // a fork offered to the original's author instead of published: what it changes, for them to
  // read. Undefined leaves the record's suggestion as it is.
  suggestNote?: string;
  // the face has the Watch Pro 2's animated image — the store's badge (editor's $animated)
  animated: boolean;
}

// openedId — id of the currently-open own record to update in place, resolved by the model
// from $openedWf (attach()); undefined creates a new record. forkedFrom — id of the face that new
// record was started from; only read on create, the server never lets it change afterwards
type SaveParams = SavePayload & { openedId?: string; forkedFrom?: string };

export const saveFx = createEffect(async (p: SaveParams) => {
  if (p.bin.length > MAX_BIN)
    throw new Error(
      `bin is ${(p.bin.length / 1024 / 1024).toFixed(2)} MB — limit is ${(MAX_BIN / 1024 / 1024).toFixed(2)} MB`,
    );
  const fd = new FormData();

  fd.set("name", p.name);
  if (p.description !== undefined) fd.set("description", p.description);
  if (p.device !== undefined) fd.set("device", p.device);
  fd.set("owner", p.ownerId);
  fd.set("published", p.published ? "true" : "false");
  fd.set("animated", p.animated ? "true" : "false");
  fd.set("bin", new Blob([p.bin as BlobPart]), `${p.name || "watchface"}.bin`);
  fd.set("preview", p.preview, "preview.png");
  if (p.forkedFrom && !p.openedId) fd.set("forked_from", p.forkedFrom);
  if (p.suggestNote !== undefined) {
    fd.set("suggestion", "pending");
    fd.set("fork_note", p.suggestNote);
  }
  const col = pb.collection("watchfaces");

  return p.openedId
    ? col.update(p.openedId, fd, { expand: EXPAND })
    : col.create(fd, { expand: EXPAND });
});

export const togglePublishFx = createEffect((wf: RecordModel) =>
  pb.collection("watchfaces").update(wf.id, { published: !wf.published }, { expand: EXPAND }),
);

// downloads counter also bumps on a successful flash to the watch — no auth check
export const bumpDownloadsFx = createEffect((wfId: string) =>
  pb.send(`/api/wf/${wfId}/bump-downloads`, { method: "POST" }),
);
