// The Nightly page (/nightly): an account switches its own `users.role` between ordinary and
// "tester", which is what lists the firmware drafts for it (fmc_pocketbase 1756300000_tester_optin.js;
// the server's rules decide, here and in FMC Companion). A moderator has the drafts already, and
// that role isn't theirs to change.
import { createEvent, createStore, sample } from "effector";
import { reset } from "patronum";
import { pbErrorMessage } from "$lib/shared/api";
import * as authApi from "./auth.api";
import { $user } from "./auth.model";

export const $nightly = $user.map((user): "off" | "on" | "moderator" =>
  user?.role === "moderator" ? "moderator" : user?.role === "tester" ? "on" : "off",
);
/** the "I accept the risk" tick that turning it on waits for */
export const $nightlyAccepted = createStore(false);
export const $nightlyErr = createStore("");
export const $nightlySaving = authApi.setRoleFx.pending;

export const nightlyOpened = createEvent();
export const nightlyAcceptedSet = createEvent<boolean>();
export const nightlySet = createEvent<boolean>();

sample({
  clock: nightlyAcceptedSet,
  target: $nightlyAccepted,
});
// PocketBase hands the saved record to pb.authStore, which is what moves $user
sample({
  clock: nightlySet,
  source: { user: $user, nightly: $nightly, accepted: $nightlyAccepted },
  filter: ({ user, nightly, accepted }, on) =>
    Boolean(user) && nightly !== "moderator" && (accepted || !on),
  fn: ({ user }, on) => ({ id: user!.id, role: on ? ("tester" as const) : ("" as const) }),
  target: authApi.setRoleFx,
});
sample({
  clock: authApi.setRoleFx.failData,
  fn: (e) => pbErrorMessage(e, "role"),
  target: $nightlyErr,
});
reset({ clock: [nightlyOpened, nightlySet], target: $nightlyErr });
reset({ clock: [nightlyOpened, authApi.setRoleFx.done], target: $nightlyAccepted });
