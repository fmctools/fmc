// Marketplace: effector stores on top of PocketBase.
import { attach, combine, createEffect, createEvent, createStore, sample } from "effector";
import { reset } from "patronum";
import type { RecordModel } from "pocketbase";
import { goto } from "$app/navigation";
import { fileUrl } from "$lib/shared/api";
import { authModel, profileModel } from "$lib/modules/auth/model";
import { bleModel } from "$lib/modules/device/model";
import { editorModel } from "$lib/modules/editor/model";
// The watchface page draws the real dial rather than the still preview, so it needs the editor's
// domain layer (the .bin reader and the renderer's inputs) — not its model, which is the editor's
// own session. Everything the renderer itself needs stays in the component that draws.
import { parseBin } from "$lib/modules/editor/core/format";
import { fromLegacy, type Doc } from "$lib/modules/editor/core/document/doc";
import { decodeAssets } from "$lib/modules/editor/core/render/pixels";
import type { ImageStore } from "$lib/modules/editor/core/render/canvas";
import { creditFrom, forkCredit } from "../lib/forks";
import { topCreators } from "../lib/top-creators";
import * as marketApi from "./market.api";
import { t } from "../i18n";

export type { SavePayload } from "./market.api";

// api effects stay private — components only dispatch the *Requested events below

// ---- stores ----
export const $marketLoading = marketApi.loadMarketFx.pending;
export const $myLoading = marketApi.loadMyFx.pending;
export const $removing = marketApi.removeFx.pending;
// watchface opened in the editor from the market/my pages — Save/Publish update it in place instead of spawning copies
export const $openedWf = createStore<RecordModel | null>(null);
// wf record currently loaded in the editor, regardless of owner — narrower than $openedWf
// (which only tracks the caller's OWN record, for save-in-place) wouldn't do: flashing someone
// else's design should still count as a download. Cleared on New/drag-drop import (faceDetached),
// which have no backing record at all.
export const $loadedWf = createStore<RecordModel | null>(null);
// Someone else's watchface, open in the editor: saving it makes a fork, which credits the
// original's author. ponytail: only a face opened from its record is known to be someone's —
// a downloaded .bin opened as a file has no record (faceDetached) and saves without credit.
// Upgrade path: a hash of each published .bin on the server, matched on create.
export const $foreignWf = combine($loadedWf, $openedWf, (loaded, opened) =>
  opened ? null : loaded,
);
/** Whom the open face credits, or will once it's saved — the publish dialog says so. */
export const $forkCredit = combine($openedWf, $foreignWf, (opened, foreign) =>
  opened ? forkCredit(opened) : foreign && creditFrom(foreign),
);
// editor.svelte's "Save" and PublishDialog's "Publish" both hit saveFx but need different
// done/error handling (Publish also navigates + closes the dialog) and are mounted on the same
// page at the same time — a shared done/err reaction would make one react to the other's call,
// so each gets its own request event and $saveKind picks out which done/failData was whose. All
// of the follow-up (dialog open state, navigation, error banner) lives here, not in components.
const $saveKind = createStore<"draft" | "publish" | null>(null);
export const $publishDialogOpen = createStore(false);
/** The publish dialog's form. `device` is a `market/lib/devices` value, "" until picked. */
export interface PublishForm {
  name: string;
  description: string;
  device: string;
  /** Where a fork goes: to the original's author as its next version, or out as a face of its own.
   *  "own" for anything that isn't a fork. */
  as: "suggestion" | "own";
  /** What a suggestion changes, for that author. */
  note: string;
}
export const $publishForm = createStore<PublishForm>({
  name: "",
  description: "",
  device: "",
  as: "own",
  note: "",
});
// an already-published own face reopens the dialog to edit its details rather than to publish
export const $publishEditing = combine(
  $openedWf,
  authModel.$user,
  (wf, user) => Boolean(wf?.published) && wf?.owner === user?.id,
);
// a fork that isn't out yet, of a face that still is, by somebody else
export const $canSuggest = combine(
  $forkCredit,
  $publishEditing,
  authModel.$user,
  (credit, editing, user) =>
    Boolean(credit?.face && user && credit.authorId !== user.id) && !editing,
);
// A first publish has to say which watch it's for — no default on purpose: the editor renders
// both watches identically, so a guess would re-create the mislabelling the field exists to end.
// Editing details doesn't insist: most published faces predate the field, and fixing a typo in
// one shouldn't be held hostage to it.
export const $publishReady = combine($publishForm, $publishEditing, (form, editing) =>
  form.as === "suggestion"
    ? Boolean(form.note.trim())
    : Boolean(form.name.trim()) && (editing || Boolean(form.device)),
);
// marketLoadRequested fires on every market.svelte mount — load the catalog once per session,
// a page revisit reuses $items; reloading needs a full page refresh (or removeFx's own reload below)
const $marketRequestedOnce = createStore(false);
// the one being flashed straight from that page, without the editor — the downloads bump
// below reads it first, $loadedWf only ever knows what the editor has open
const $installingWf = createStore<RecordModel | null>(null);
export const $installed = createStore(false);
/** The parsed face behind that page: what the canvas draws, ticking against the real clock. */
export interface LiveFace {
  doc: Doc;
  store: ImageStore;
}
export const $live = createStore<LiveFace | null>(null);
/** Which screen of that face the showcase preview draws. */
export const $dialScreen = createStore<"main" | "aod">("main");
// no AOD screen means renderDoc would fall back to the main one — nothing to switch to, so the
// page doesn't offer the toggle at all
export const $hasAod = $live.map((live) =>
  Boolean(live?.doc.screens.some((s) => s.kind === "aod")),
);
// the same bytes an install sends — fetched once, whichever happens first
const $bin = createStore<Uint8Array | null>(null);
export const $likes = createStore<RecordModel[]>([]);
// the single record behind the showcase page (/market/[id]) — refetched on every mount, so
// it doesn't need patching when downloads/likes move elsewhere
export const $watchface = createStore<RecordModel | null>(null);
export const $watchfaceLoading = marketApi.loadWatchfaceFx.pending;
// the owner, or a moderator (`users.role`, which a superuser sets in the PocketBase admin UI): who
// may delete or unpublish the face — the watchfaces rules' test, so the menu never offers what
// the server refuses
export const $canModerate = combine($watchface, authModel.$user, (wf, user) =>
  Boolean(wf && user && (wf.owner === user.id || user.role === "moderator")),
);
export const $items = createStore<RecordModel[]>([]);
// creators over the "Top creators" thresholds — see lib/top-creators. Derived from the
// catalog and likes the page already holds, so it follows a like or a download as they land.
export const $topCreators = combine($items, $likes, (items, likes) => topCreators(items, likes));

interface MarketView {
  // which shelf of the root page: "all", "mine" (?mine) or "liked" (?liked)
  shelf: string;
  scrollTop: number;
  visibleCount: number;
  query: string;
  sort: string;
  device: string;
  /** "" is the stock firmware; `figos` shows the figOS apps that draw the face */
  os: string;
}

export const $marketView = createStore<MarketView>({
  shelf: "all",
  scrollTop: 0,
  visibleCount: 60,
  query: "",
  sort: "new",
  device: "",
  os: "",
});

export const $myItems = createStore<RecordModel[]>([]);
// new versions of the signed-in user's faces, waiting for their answer
export const $suggestions = createStore<RecordModel[]>([]);
export const $answering = marketApi.answerSuggestionFx.pending;
export const $publishToggling = marketApi.togglePublishFx.pending;
export const $marketErr = createStore("");
// the snackbar's × / swipe / timeout
export const marketErrDismissed = createEvent();
// creator profile (/user/[id]) — the viewed user and their published faces
export const $profile = createStore<RecordModel | null>(null);
export const $profileItems = createStore<RecordModel[]>([]);
export const $profileLoading = marketApi.loadProfileFx.pending;

// ---- events ----
export const marketLoadRequested = createEvent();
export const marketViewPatched = createEvent<Partial<MarketView>>();

sample({
  clock: marketViewPatched,
  source: $marketView,
  fn: (view, patch) => {
    const next = { ...view, ...patch };

    if (
      next.query !== view.query ||
      next.sort !== view.sort ||
      next.device !== view.device ||
      next.os !== view.os ||
      next.shelf !== view.shelf
    ) {
      next.visibleCount = 60;
      next.scrollTop = 0;
    }
    return next;
  },
  target: $marketView,
});

export const myLoadRequested = createEvent<string>();
// fired by profile.svelte on mount and whenever the id in the url changes
export const profileLoadRequested = createEvent<string>();
export const removeRequested = createEvent<RecordModel>();
export const publishToggleRequested = createEvent<RecordModel>();
export const suggestionAnswered = createEvent<marketApi.SuggestionAnswer>();
export const openedWfSet = createEvent<RecordModel | null>();
// fired by the component on New / drag-drop import — the loaded face has no backing record
export const faceDetached = createEvent();
// "open in editor" from a market/my card or the watchface page: go to the editor at once and
// fetch the .bin behind it, handing the bytes to the editor model when they land
export const editRequested = createEvent<RecordModel>();
// the showcase page: flash the face to the watch without the editor
export const installRequested = createEvent<RecordModel>();
export const saveDraftRequested = createEvent<marketApi.SavePayload>();
export const publishRequested = createEvent<marketApi.SavePayload>();
export const publishDialogOpened = createEvent();
export const publishDialogClosed = createEvent();
export const publishFormPatched = createEvent<Partial<PublishForm>>();
// showcase page: load one watchface by id, and open its page from a card
export const watchfaceRequested = createEvent<string>();
// cross-module signal (analytics counts views): a finished load, unlike $watchface, which a
// download bump rewrites too
export const watchfaceLoaded = createEvent<RecordModel>();
// showcase page: switch the preview between the normal render and the always-on one
export const dialScreenSet = createEvent<"main" | "aod">();
export const likeToggleRequested = createEvent<{
  wf: RecordModel;
  userId: string;
}>();

// ---- effects ----
const openInEditorFx = createEffect(async (wf: RecordModel) => {
  const buf = await (await fetch(fileUrl(wf, "bin"))).arrayBuffer();

  return { wf, buf };
});
const navigateToEditorFx = createEffect(() => goto("/editor"));
const binOfFx = createEffect(
  async (wf: RecordModel) => new Uint8Array(await (await fetch(fileUrl(wf, "bin"))).arrayBuffer()),
);
// the still preview is a fallback, not the plan: parse the file and hand the renderer the same
// two things the editor gives it — the document and its decoded pixels
const liveFx = createEffect(async (bin: Uint8Array): Promise<LiveFace> => {
  const { doc } = fromLegacy(parseBin(bin));

  return { doc, store: { assets: doc.images, cache: await decodeAssets(doc.images) } };
});
// install from the watchface page: the .bin is all the watch needs, the editor never enters it
const fetchBinFx = attach({
  source: $bin,
  async effect(cached, wf: RecordModel) {
    return {
      bin: cached ?? (await binOfFx(wf)),
      // the watch reports ids only — the market preview is what makes it recognisable later
      preview: fileUrl(wf, "preview"),
      key: wf.id,
    };
  },
});
export const $installing = combine(
  fetchBinFx.pending,
  bleModel.$flashing,
  (fetching, flashing) => fetching || flashing,
);
// resolves openedId/forkedFrom from what's open so the api layer doesn't need to know about
// model state
const saveFx = attach({
  source: { opened: $openedWf, foreign: $foreignWf },
  effect: marketApi.saveFx,
  mapParams: (p: marketApi.SavePayload, { opened, foreign }) => ({
    ...p,
    openedId: opened && opened.owner === p.ownerId ? opened.id : undefined,
    forkedFrom: foreign?.id,
  }),
});
export const $savePending = saveFx.pending;
const navigateToMarketFx = createEffect(() => goto("/"));
const navigateToFaceFx = createEffect((id: string) => goto(`/market/${id}`));
// `mine` is the caller's existing like, resolved from $likes when the click lands (see the
// likeToggleRequested sample) — before the optimistic update rewrites $likes. It rides along
// in the params so a failed request can put that very record back.
type LikeToggle = { wf: RecordModel; userId: string; mine?: RecordModel };
const toggleLikeFx = attach({
  effect: marketApi.toggleLikeFx,
  mapParams: ({ wf, userId, mine }: LikeToggle) => ({ wf, userId, mineId: mine?.id }),
});
// one toggle at a time: the heart is disabled while it is in flight
export const $likePending = toggleLikeFx.pending;
// the placeholder a like shows as until the server's list replaces it
const optimisticLike = (wf: RecordModel, userId: string) =>
  ({
    id: `optimistic-${wf.id}`,
    collectionId: "",
    collectionName: "likes",
    watchface: wf.id,
    user: userId,
  }) as RecordModel;

// bumpDownloadsFx.done only carries back {} — patch the count locally on every successful
// flash instead of waiting for a refetch (market list loads once per session, see above)
const bumpDownloads = (list: RecordModel[], wfId: string) =>
  list.map((i) => (i.id === wfId ? { ...i, downloads: (i.downloads || 0) + 1 } : i));

// ---- business logic ----
sample({
  clock: marketLoadRequested,
  source: $marketRequestedOnce,
  filter: (requested) => !requested,
  target: marketApi.loadMarketFx,
});
sample({
  clock: marketLoadRequested,
  fn: () => true,
  target: $marketRequestedOnce,
});

sample({
  clock: myLoadRequested,
  target: marketApi.loadMyFx,
});

sample({
  clock: profileLoadRequested,
  target: marketApi.loadProfileFx,
});
sample({
  clock: marketApi.loadProfileFx.doneData,
  fn: (d) => d.user,
  target: $profile,
});
sample({
  clock: marketApi.loadProfileFx.doneData,
  fn: (d) => d.items,
  target: $profileItems,
});
sample({
  clock: marketApi.loadProfileFx.doneData,
  fn: (d) => d.likes,
  target: $likes,
});
// don't let the previous creator's name and grid sit on screen while the next one loads
reset({ clock: profileLoadRequested, target: [$profile, $profileItems] });
// the owner edited their own profile: show it in place, no reload
sample({
  clock: profileModel.profileSaved,
  source: $profile,
  filter: (p, saved) => p?.id === saved.id,
  fn: (_, saved) => saved,
  target: $profile,
});

sample({
  clock: watchfaceRequested,
  target: marketApi.loadWatchfaceFx,
});
// drop the previous record while the new one loads — otherwise navigating from one showcase
// page to another shows the old face under the new id
sample({
  clock: watchfaceRequested,
  fn: () => null,
  target: $watchface,
});
sample({
  clock: marketApi.loadWatchfaceFx.doneData,
  fn: ({ wf }) => wf,
  target: [$watchface, watchfaceLoaded],
});
// fold this face's likes into the shared list, so the showcase page counts and toggles them
// with the same $likes/likeToggleRequested the grid uses
sample({
  clock: marketApi.loadWatchfaceFx.doneData,
  source: $likes,
  fn: (all, { wf, likes }) => [...all.filter((l) => l.watchface !== wf.id), ...likes],
  target: $likes,
});

sample({
  clock: removeRequested,
  target: marketApi.removeFx,
});
sample({
  clock: marketApi.removeFx.done,
  target: marketApi.loadMarketFx,
});
// deleted or unpublished from its own showcase page: nothing left to show there (a moderator
// can't even view an unpublished face), and the market shelf has to drop it
sample({
  clock: marketApi.removeFx.done,
  source: $watchface,
  filter: (wf, { params }) => wf?.id === params.id,
  target: navigateToMarketFx,
});
sample({
  clock: marketApi.togglePublishFx.doneData,
  source: $watchface,
  filter: (wf, r) => wf?.id === r.id && !r.published,
  target: navigateToMarketFx,
});
sample({
  clock: marketApi.togglePublishFx.doneData,
  filter: (r) => !r.published,
  target: marketApi.loadMarketFx,
});

sample({
  clock: publishToggleRequested,
  target: marketApi.togglePublishFx,
});
// published from its own page (a declined suggestion going out as a fork): show it as it is now
sample({
  clock: marketApi.togglePublishFx.doneData,
  source: $watchface,
  filter: (wf, r) => wf?.id === r.id && r.published,
  fn: (_, r) => r,
  target: $watchface,
});

// linked to its original by a moderator (link.model): the page shows the credit, and the shelf is
// fetched again because the face's own forks may have moved with it
sample({
  clock: marketApi.linkOriginalFx.doneData,
  source: $watchface,
  filter: (wf, r) => wf?.id === r.id,
  fn: (_, r) => r,
  target: $watchface,
});
sample({
  clock: marketApi.linkOriginalFx.done,
  target: marketApi.loadMarketFx,
});

// ---- suggestions ----
// asked for on every visit to the shelf, where the inbox is. A failure stays quiet: it isn't
// what the page was opened for
sample({
  clock: [marketLoadRequested, authModel.$user],
  source: authModel.$user,
  filter: Boolean,
  fn: (user) => user.id,
  target: marketApi.loadSuggestionsFx,
});
sample({
  clock: marketApi.loadSuggestionsFx.doneData,
  target: $suggestions,
});
sample({
  clock: authModel.$user,
  filter: (user) => !user,
  fn: () => [],
  target: $suggestions,
});
sample({
  clock: suggestionAnswered,
  target: marketApi.answerSuggestionFx,
});
sample({
  clock: marketApi.answerSuggestionFx.done,
  source: $suggestions,
  fn: (list, { params }) => list.filter((s) => s.id !== params.wf.id),
  target: $suggestions,
});
// an accepted one is on the author's own face now, with new art for the shelf; a declined one is
// no longer theirs to see
sample({
  clock: marketApi.answerSuggestionFx.done,
  filter: ({ params }) => params.answer === "accept",
  fn: ({ params }) => params.wf.forked_from as string,
  target: navigateToFaceFx,
});
sample({
  clock: marketApi.answerSuggestionFx.done,
  filter: ({ params }) => params.answer === "accept",
  target: marketApi.loadMarketFx,
});
sample({
  clock: marketApi.answerSuggestionFx.done,
  filter: ({ params }) => params.answer === "decline",
  target: navigateToMarketFx,
});

sample({
  clock: openedWfSet,
  target: $openedWf,
});

sample({
  clock: faceDetached,
  fn: () => null,
  target: [$openedWf, $loadedWf, $installingWf, editorModel.faceKeySet],
});

// a different face on screen than the one that was just installed
reset({ clock: watchfaceRequested, target: [$installed, $live, $bin, $dialScreen] });

sample({
  clock: dialScreenSet,
  target: $dialScreen,
});

// the page draws the dial for real: fetch the file, parse it, decode its pixels
sample({
  clock: marketApi.loadWatchfaceFx.doneData,
  fn: ({ wf }) => wf,
  target: binOfFx,
});
sample({
  clock: binOfFx.doneData,
  target: [$bin, liveFx],
});
sample({
  clock: liveFx.doneData,
  target: $live,
});
// a file we can't parse or decode isn't worth an error banner — the still preview stays up,
// and everything else on the page (install included) works off the bytes regardless

sample({
  clock: installRequested,
  target: [fetchBinFx, $installingWf],
});
sample({
  clock: fetchBinFx.doneData,
  target: bleModel.flashRequested,
});
sample({
  clock: bleModel.flashDone,
  source: $installingWf,
  filter: Boolean,
  fn: () => true,
  target: $installed,
});
reset({ clock: installRequested, target: $installed });
// whichever of the two acted last owns the flash: opening a face in the editor hands the
// downloads bump back to $loadedWf
sample({
  clock: openInEditorFx.doneData,
  fn: () => null,
  target: $installingWf,
});

// Open the editor first and let it show its own loading state: the .bin is a megabyte over the
// network, and waiting for it on the page the user just left off reads as a frozen site.
sample({
  clock: editRequested,
  target: [openInEditorFx, navigateToEditorFx, editorModel.bytesAwaited],
});
sample({
  clock: openInEditorFx.failData,
  fn: (e) => e.message,
  target: editorModel.errored,
});

sample({
  clock: openInEditorFx.doneData,
  source: authModel.$user,
  fn: (user, { wf }) => (user && wf.owner === user.id ? wf : null),
  target: openedWfSet,
});
sample({
  clock: openInEditorFx.doneData,
  fn: ({ wf }) => wf,
  target: $loadedWf,
});
// signing in or out with a face open changes whose it is: your own must not become a fork of
// itself, nor someone else's be saved as if it were yours
sample({
  clock: authModel.$user,
  source: $loadedWf,
  filter: Boolean,
  fn: (wf, user) => (user && wf.owner === user.id ? wf : null),
  target: openedWfSet,
});
// the record id doubles as the key the editor stores this face's layer names under
sample({
  clock: openInEditorFx.doneData,
  fn: ({ wf, buf }) => ({ buf, label: wf.name, key: wf.id }),
  target: editorModel.loadRequested,
});

sample({
  clock: saveFx.doneData,
  target: openedWfSet,
});
sample({
  clock: saveFx.doneData,
  target: $loadedWf,
});
// the first save mints the record — from here on the names have somewhere to live
sample({
  clock: saveFx.doneData,
  fn: (wf) => wf.id,
  target: editorModel.faceKeySet,
});
// Saving replaces the record's bin AND its preview file, so the cached catalog lists would
// keep showing the old art (and old name) until a full page reload — $items is only fetched
// once per session on purpose. Patch the saved record in wherever it already is.
const replaceSaved = (list: RecordModel[], r: RecordModel) =>
  list.map((i) => (i.id === r.id ? r : i));

sample({
  clock: saveFx.doneData,
  source: $items,
  fn: replaceSaved,
  target: $items,
});
sample({
  clock: saveFx.doneData,
  source: $myItems,
  fn: replaceSaved,
  target: $myItems,
});

sample({
  clock: [saveDraftRequested, publishRequested],
  target: saveFx,
});

sample({
  clock: saveDraftRequested,
  fn: () => "draft" as const,
  target: $saveKind,
});
sample({
  clock: publishRequested,
  fn: () => "publish" as const,
  target: $saveKind,
});

sample({
  clock: saveFx.failData,
  source: { saveKind: $saveKind, t },
  filter: ({ saveKind }) => saveKind === "draft",
  fn: ({ t: tr }, e) => tr.saveFailed(e.message),
  target: editorModel.errored,
});

sample({
  clock: publishDialogOpened,
  fn: () => true,
  target: $publishDialogOpen,
});

sample({
  clock: publishDialogClosed,
  fn: () => false,
  target: $publishDialogOpen,
});

// the form starts from the record when there is one — otherwise re-publishing would wipe the
// description with "" and drop the device the face already carries. A fork takes the original's
// device, the words are its author's own to write — and is offered to that original first, unless
// that was already answered.
sample({
  clock: publishDialogOpened,
  source: {
    wf: $openedWf,
    foreign: $foreignWf,
    doc: editorModel.$doc,
    canSuggest: $canSuggest,
  },
  fn: ({ wf, foreign, doc, canSuggest }): PublishForm => ({
    name: wf?.name || doc?.name || "Custom",
    description: wf?.description ?? "",
    device: (wf ?? foreign)?.device ?? "",
    as:
      canSuggest && wf?.suggestion !== "accepted" && wf?.suggestion !== "declined"
        ? "suggestion"
        : "own",
    note: wf?.fork_note ?? "",
  }),
  target: $publishForm,
});
sample({
  clock: publishFormPatched,
  source: $publishForm,
  fn: (form, patch) => ({ ...form, ...patch }),
  target: $publishForm,
});

sample({
  clock: saveFx.done,
  source: $saveKind,
  filter: (k) => k === "publish",
  fn: () => false,
  target: $publishDialogOpen,
});

sample({
  clock: saveFx.failData,
  source: $saveKind,
  filter: (k) => k === "publish",
  fn: () => false,
  target: $publishDialogOpen,
});

sample({
  clock: saveFx.failData,
  source: { saveKind: $saveKind, t },
  filter: ({ saveKind }) => saveKind === "publish",
  fn: ({ t: tr }, e) => tr.publishFailed(e.message),
  target: editorModel.errored,
});

sample({
  clock: saveFx.doneData,
  source: $saveKind,
  filter: (k, r) => k === "publish" && r.suggestion !== "pending",
  target: navigateToMarketFx,
});
// a suggestion isn't on the shelf: its own page says it's waiting
sample({
  clock: saveFx.doneData,
  source: $saveKind,
  filter: (k, r) => k === "publish" && r.suggestion === "pending",
  fn: (_, r) => r.id,
  target: navigateToFaceFx,
});

sample({
  clock: marketApi.loadMarketFx.doneData,
  fn: (d) => d.likes,
  target: $likes,
});

// Optimistic: the heart flips the moment it's pressed, the server's list replaces the guess
// when it answers, and a failed request takes the guess back (the error itself goes to
// marketErr with the rest).
sample({
  clock: likeToggleRequested,
  source: { likes: $likes, pending: $likePending },
  filter: ({ pending }) => !pending,
  fn: ({ likes }, { wf, userId }): LikeToggle => ({
    wf,
    userId,
    mine: likes.find((l) => l.watchface === wf.id && l.user === userId),
  }),
  target: toggleLikeFx,
});
sample({
  clock: toggleLikeFx,
  source: $likes,
  fn: (likes, { wf, userId, mine }) =>
    mine ? likes.filter((l) => l.id !== mine.id) : [...likes, optimisticLike(wf, userId)],
  target: $likes,
});
sample({
  clock: toggleLikeFx.doneData,
  target: $likes,
});
sample({
  clock: toggleLikeFx.fail,
  source: $likes,
  fn: (likes, { params: { wf, userId, mine } }) =>
    mine ? [...likes, mine] : likes.filter((l) => l.id !== optimisticLike(wf, userId).id),
  target: $likes,
});

sample({
  clock: marketApi.loadMarketFx.doneData,
  fn: (d) => d.items,
  target: $items,
});

sample({
  clock: marketApi.loadMyFx.doneData,
  target: $myItems,
});

sample({
  clock: marketApi.togglePublishFx.doneData,
  source: $myItems,
  fn: (list, r) => list.map((i) => (i.id === r.id ? r : i)),
  target: $myItems,
});

sample({
  clock: marketApi.removeFx.done,
  source: $myItems,
  fn: (list, { params }) => list.filter((i) => i.id !== params.id),
  target: $myItems,
});

sample({
  clock: [
    marketApi.loadMarketFx.failData,
    marketApi.loadMyFx.failData,
    marketApi.loadProfileFx.failData,
    marketApi.loadWatchfaceFx.failData,
    fetchBinFx.failData,
    toggleLikeFx.failData,
    marketApi.removeFx.failData,
    marketApi.togglePublishFx.failData,
    marketApi.answerSuggestionFx.failData,
    marketApi.linkOriginalFx.failData,
  ],
  // ClientResponseError.isAbort — the SDK auto-cancels a request when an identical one is
  // fired (same collection+params), so the "loser" is never a real failure: a newer identical
  // request is already in flight. Nothing to show the user.
  filter: (e) => !(e as { isAbort?: boolean }).isAbort,
  fn: (e) => e.message,
  target: $marketErr,
});

// downloads counter also bumps on a successful flash to the watch — no auth check, own or not
sample({
  clock: bleModel.flashDone,
  source: combine($installingWf, $loadedWf, (installing, loaded) => installing || loaded),
  filter: Boolean,
  fn: (wf) => wf.id,
  target: marketApi.bumpDownloadsFx,
});
sample({
  clock: marketApi.bumpDownloadsFx.done,
  source: $items,
  fn: (list, { params: wfId }) => bumpDownloads(list, wfId),
  target: $items,
});
sample({
  clock: marketApi.bumpDownloadsFx.done,
  source: $myItems,
  fn: (list, { params: wfId }) => bumpDownloads(list, wfId),
  target: $myItems,
});
sample({
  clock: marketApi.bumpDownloadsFx.done,
  source: $watchface,
  filter: (wf, { params: wfId }) => wf?.id === wfId,
  fn: (wf, _p) => ({ ...wf!, downloads: (wf!.downloads || 0) + 1 }),
  target: $watchface,
});

// any successful load clears the banner — otherwise a one-off failure (or a request the SDK
// auto-cancelled) stayed on screen for the rest of the session, /my never reset it at all
reset({
  clock: [
    marketApi.loadMarketFx.done,
    marketApi.loadMyFx.done,
    marketApi.loadProfileFx.done,
    marketApi.loadWatchfaceFx.done,
    marketErrDismissed,
  ],
  target: $marketErr,
});
