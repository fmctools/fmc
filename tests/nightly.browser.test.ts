// /nightly: turning it on waits for the risk tick, a moderator's role is never written, and the
// firmware shelf is asked again once the role — which decides what the server lists — changes.
import { expect, test } from "vitest";
import { allSettled, fork } from "effector";
import type { AuthRecord, RecordModel } from "pocketbase";
import { authModel, nightlyModel } from "$lib/modules/auth/model";
import * as authApi from "$lib/modules/auth/model/auth.api";
import { storeModel } from "$lib/modules/store/model";
import * as storeApi from "$lib/modules/store/model/store.api";

const user = (role: string) => ({ id: "u1", role }) as unknown as AuthRecord;

const setup = (role: string | null, fail = false) => {
  const sent: unknown[] = [];
  const scope = fork({
    values: [[authModel.$user, role === null ? null : user(role)]],
    handlers: [
      [
        authApi.setRoleFx,
        (p: { role: string }) => {
          sent.push(p);
          if (fail) throw new Error("offline");
          return user(p.role);
        },
      ],
    ],
  });

  return { scope, sent };
};

test("turning on waits for the tick, turning off doesn't", async () => {
  const { scope, sent } = setup("");

  await allSettled(nightlyModel.nightlySet, { scope, params: true });
  expect(sent).toEqual([]);

  await allSettled(nightlyModel.nightlyAcceptedSet, { scope, params: true });
  await allSettled(nightlyModel.nightlySet, { scope, params: true });
  expect(sent).toEqual([{ id: "u1", role: "tester" }]);
  // asked again next time
  expect(scope.getState(nightlyModel.$nightlyAccepted)).toBe(false);

  await allSettled(nightlyModel.nightlySet, { scope, params: false });
  expect(sent[1]).toEqual({ id: "u1", role: "" });
});

test("nothing is sent for a moderator or a visitor", async () => {
  for (const role of ["moderator", null]) {
    const { scope, sent } = setup(role);

    await allSettled(nightlyModel.nightlyAcceptedSet, { scope, params: true });
    await allSettled(nightlyModel.nightlySet, { scope, params: true });
    await allSettled(nightlyModel.nightlySet, { scope, params: false });
    expect(sent).toEqual([]);
  }
});

test("a refused change is reported and the tick stays", async () => {
  const { scope } = setup("", true);

  await allSettled(nightlyModel.nightlyAcceptedSet, { scope, params: true });
  await allSettled(nightlyModel.nightlySet, { scope, params: true });
  expect(scope.getState(nightlyModel.$nightlyErr)).toBe("offline");
  expect(scope.getState(nightlyModel.$nightly)).toBe("off");
  expect(scope.getState(nightlyModel.$nightlyAccepted)).toBe(true);
});

test("a new role makes the firmware list stale, the same one doesn't", async () => {
  let calls = 0;
  const scope = fork({
    values: [[authModel.$user, user("")]],
    handlers: [
      [
        storeApi.loadFirmwaresFx,
        () => {
          calls++;
          return [] as RecordModel[];
        },
      ],
    ],
  });
  const open = () => allSettled(storeModel.firmwaresRequested, { scope });

  await open();
  await allSettled(authModel.$user, { scope, params: { ...user("")!, name: "renamed" } });
  await open();
  expect(calls).toBe(1);

  await allSettled(authModel.$user, { scope, params: user("tester") });
  await open();
  expect(calls).toBe(2);
});
