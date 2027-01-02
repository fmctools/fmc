// Saving someone else's face makes a fork that names the face it came from; the author's own face
// is still updated in place. The credit itself is the server's (fmc_pocketbase tests/roles.mjs).
import { test, expect, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import { allSettled, fork } from "effector";
import type { RecordModel } from "pocketbase";
import { authModel } from "$lib/modules/auth/model";
import { marketModel } from "$lib/modules/market/model";
import * as marketApi from "$lib/modules/market/model/market.api";
import { creditFrom, creditHref, forkCredit } from "$lib/modules/market/lib/forks";
import { SuggestionPanel } from "$lib/modules/market/components/suggestion-panel";
import { WatchfaceCard } from "$lib/modules/market/components/watchface-card";

const rec = (r: Record<string, unknown>) => r as unknown as RecordModel;
const me = rec({ id: "u2", name: "Forker" });
const original = rec({
  id: "wf1",
  name: "Dial",
  owner: "u1",
  published: true,
  device: "watch_3_pro",
  expand: { owner: { id: "u1", name: "Ann" } },
});
const forked = rec({
  id: "wf2",
  name: "My dial",
  owner: "u2",
  published: true,
  forked_from: "wf1",
  forked_author: "u1",
  expand: { owner: me, forked_from: original, forked_author: { id: "u1", name: "Ann" } },
});
const payload = {
  name: "My dial",
  ownerId: "u2",
  bin: new Uint8Array(1),
  preview: new Blob(),
  published: false,
  animated: false,
};

test("a foreign face saves as a fork, and the fork then updates in place", async () => {
  const save = vi.fn(async (_p: { openedId?: string; forkedFrom?: string }) => forked);
  const scope = fork({
    values: [
      [authModel.$user, me],
      [marketModel.$loadedWf, original],
    ],
    handlers: [[marketApi.saveFx, save]],
  });

  await allSettled(marketModel.publishDialogOpened, { scope });
  expect(scope.getState(marketModel.$forkCredit)).toMatchObject({ author: "Ann" });
  expect(scope.getState(marketModel.$publishForm).device).toBe("watch_3_pro");

  await allSettled(marketModel.saveDraftRequested, { scope, params: payload });
  expect(save.mock.calls[0][0]).toMatchObject({ forkedFrom: "wf1", openedId: undefined });

  await allSettled(marketModel.saveDraftRequested, { scope, params: payload });
  expect(save.mock.calls[1][0]).toMatchObject({ forkedFrom: undefined, openedId: "wf2" });
  expect(scope.getState(marketModel.$forkCredit)).toMatchObject({ author: "Ann" });
});

test("signing in with your own face open doesn't make it a fork", async () => {
  const scope = fork({ values: [[marketModel.$loadedWf, forked]] });

  expect(scope.getState(marketModel.$foreignWf)?.id).toBe("wf2");
  await allSettled(authModel.$user, { scope, params: me });
  expect(scope.getState(marketModel.$foreignWf)).toBeNull();
  expect(scope.getState(marketModel.$openedWf)?.id).toBe("wf2");
});

test("a fork of a fork credits the original, and the author outlives the face", () => {
  expect(forkCredit(original)).toBeNull();
  expect(creditFrom(forked)).toEqual(creditFrom(original));

  const orphan = forkCredit(rec({ ...forked, forked_from: "", expand: { owner: me } }))!;

  expect(orphan.face).toBeNull();
  expect(creditHref(orphan)).toBe("/user/u1");
});

test("a fork's card names the original author, an ordinary card doesn't", async () => {
  const screen = await render(WatchfaceCard, { wf: forked });

  await expect
    .element(screen.getByRole("link", { name: "Fork of Dial by Ann" }))
    .toHaveAttribute("href", "/market/wf1");
  await screen.rerender({ wf: original });
  expect(screen.container.querySelector('[aria-label^="Fork"]')).toBeNull();
});

test("a fork is offered to the author first, and needs a note rather than a device", async () => {
  const save = vi.fn(async (_p: { suggestNote?: string }) => rec({ ...forked, suggestion: "" }));
  const scope = fork({
    values: [
      [authModel.$user, me],
      [marketModel.$loadedWf, rec({ ...original, device: "" })],
    ],
    handlers: [[marketApi.saveFx, save]],
  });

  await allSettled(marketModel.publishDialogOpened, { scope });
  expect(scope.getState(marketModel.$publishForm).as).toBe("suggestion");
  expect(scope.getState(marketModel.$publishReady)).toBe(false);
  await allSettled(marketModel.publishFormPatched, { scope, params: { note: "bigger digits" } });
  expect(scope.getState(marketModel.$publishReady)).toBe(true);
  await allSettled(marketModel.publishFormPatched, { scope, params: { as: "own" } });
  expect(scope.getState(marketModel.$publishReady)).toBe(false);
});

test("a declined fork, or one of your own face, isn't offered again", async () => {
  const declined = rec({ ...forked, published: false, suggestion: "declined" });
  const opened = async (wf: RecordModel, user: RecordModel) => {
    const scope = fork({
      values: [
        [authModel.$user, user],
        [marketModel.$openedWf, wf],
      ],
    });

    await allSettled(marketModel.publishDialogOpened, { scope });
    return [scope.getState(marketModel.$canSuggest), scope.getState(marketModel.$publishForm).as];
  };

  expect(await opened(declined, me)).toEqual([true, "own"]);
  expect(await opened(rec({ ...declined, owner: "u1" }), rec({ id: "u1" }))).toEqual([
    false,
    "own",
  ]);
  expect(await opened(original, rec({ id: "u1" }))).toEqual([false, "own"]);
});

test("the author gets the question, the maker gets the answer", async () => {
  const pending = rec({
    ...forked,
    published: false,
    suggestion: "pending",
    fork_note: "bigger digits",
  });
  const screen = await render(SuggestionPanel, { wf: pending, reviewing: true });

  await expect.element(screen.getByText("Forker made a new version of your Dial")).toBeVisible();
  await expect.element(screen.getByText("bigger digits")).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Accept" })).toBeVisible();

  await screen.rerender({ wf: pending, reviewing: false });
  await expect.element(screen.getByText("Waiting for Ann")).toBeVisible();
  expect(screen.getByRole("button", { name: "Accept" }).elements()).toHaveLength(0);

  await screen.rerender({ wf: rec({ ...pending, suggestion: "accepted" }), reviewing: false });
  await expect.element(screen.getByText("Ann accepted your version")).toBeVisible();
  await screen.rerender({ wf: rec({ ...pending, suggestion: "declined" }), reviewing: false });
  await expect
    .element(screen.getByRole("button", { name: "Publish as my own fork" }))
    .toBeVisible();
});
