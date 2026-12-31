// "Link to original": a moderator says which face another was copied from.
import { test, expect, vi } from "vitest";
import { allSettled, fork } from "effector";
import type { RecordModel } from "pocketbase";
import { authModel } from "$lib/modules/auth/model";
import { linkModel, marketModel } from "$lib/modules/market/model";
import * as marketApi from "$lib/modules/market/model/market.api";

const face = (id: string, name: string, author: string, created: string) =>
  ({
    id,
    name,
    owner: author,
    published: true,
    created,
    expand: { owner: { name: author } },
  }) as unknown as RecordModel;
const original = face("wf1", "Dial", "Ann", "2026-01-01");
const copy = face("wf2", "Dial", "Bob", "2026-03-01");
const newer = face("wf3", "Dial again", "Cat", "2026-05-01");
const other = face("wf4", "Rings", "Ann", "2026-02-01");
const setup = (role: string, link = vi.fn(async (_p: { original: string }) => copy)) => {
  const items = [newer, copy, other, original];
  const scope = fork({
    values: [
      [authModel.$user, { id: "m", role } as unknown as RecordModel],
      [marketModel.$watchface, copy],
      [marketModel.$items, items],
    ],
    handlers: [
      [marketApi.linkOriginalFx, link],
      [marketApi.loadMarketFx, async () => ({ items, likes: [] })],
      [marketApi.loadSuggestionsFx, async () => []],
    ],
  });
  const ids = () => scope.getState(linkModel.$linkMatches).map((w) => w.id);

  return { scope, link, ids };
};

test("only a moderator is offered it", () => {
  expect(setup("moderator").scope.getState(linkModel.$canLink)).toBe(true);
  for (const role of ["", "tester"])
    expect(setup(role).scope.getState(linkModel.$canLink)).toBe(false);
});

test("starts from the copy's name, oldest first; takes an author or a link", async () => {
  const { scope, link, ids } = setup("moderator");

  await allSettled(linkModel.linkOpened, { scope, params: copy });
  expect(ids()).toEqual(["wf1", "wf3"]);
  // a renamed copy still finds it, the closest name first
  await allSettled(linkModel.linkQuerySet, { scope, params: "Dial Again Pro" });
  expect(ids()).toEqual(["wf3", "wf1"]);
  await allSettled(linkModel.linkQuerySet, { scope, params: "ann" });
  expect(ids()).toEqual(["wf1", "wf4"]);
  await allSettled(linkModel.linkQuerySet, { scope, params: "https://fmc.tools/market/wf4" });
  expect(ids()).toEqual(["wf4"]);

  await allSettled(linkModel.linkSubmitted, { scope });
  expect(link).not.toHaveBeenCalled(); // nothing picked
  await allSettled(linkModel.linkPicked, { scope, params: other });
  await allSettled(linkModel.linkSubmitted, { scope });
  expect(link.mock.calls[0][0]).toEqual({ id: "wf2", original: "wf4" });
  expect(scope.getState(linkModel.$linking)).toBeNull();
});

test("a refusal keeps the dialog open and says why", async () => {
  const { scope } = setup(
    "moderator",
    vi.fn(() => Promise.reject(new Error("no circles"))),
  );

  await allSettled(linkModel.linkOpened, { scope, params: copy });
  await allSettled(linkModel.linkPicked, { scope, params: original });
  await allSettled(linkModel.linkSubmitted, { scope });
  expect(scope.getState(linkModel.$linkErr)).toBe("no circles");
  expect(scope.getState(linkModel.$linking)?.id).toBe("wf2");
});
