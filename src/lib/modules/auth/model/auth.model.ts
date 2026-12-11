// Auth: effector wrapper around pb.authStore.
import { createEvent, createStore, sample } from "effector";
import { reset } from "patronum";
import { ClientResponseError, type AuthRecord } from "pocketbase";
import { pb, pbErrorMessage } from "$lib/shared/api";
import * as authApi from "./auth.api";
import { t } from "../i18n";

export type LoginForm = { email: string; password: string };
export type SignupForm = { name: string; email: string; password: string; confirm: string };

// stores
export const $user = createStore<AuthRecord>(pb.authStore.record);
export const $loginPending = authApi.loginFx.pending;
export const $oauthPending = authApi.oauthFx.pending;
export const $registerPending = authApi.registerFx.pending;
export const $registerErr = createStore("");
// shared between password login and oauth — the form shows one error line regardless of method
export const $loginErr = createStore("");
export const $loginForm = createStore<LoginForm>({ email: "", password: "" });
// the address a reset link was just asked for, for the form's "check your inbox" line
export const $resetSent = createStore("");
export const $resetPending = authApi.requestResetFx.pending;
export const $signupForm = createStore<SignupForm>({
  name: "",
  email: "",
  password: "",
  confirm: "",
});

// events
const userChanged = createEvent<AuthRecord>();
export const logout = createEvent();
// effects (authApi.*) stay private to the model — components only dispatch these events
export const loginFormPatched = createEvent<Partial<LoginForm>>();
export const signupFormPatched = createEvent<Partial<SignupForm>>();
export const loginRequested = createEvent();
export const registerRequested = createEvent();
export const oauthRequested = createEvent<string>();
export const resetRequested = createEvent();
// cross-module signal (analytics counts signups) — exposed as an event, not the effect itself,
// so other models react without touching authApi. OAuth has no equivalent: the provider call is
// the same for a new account and a returning one.
export const registered = createEvent();

// business logic
pb.authStore.onChange(() => userChanged(pb.authStore.record));

sample({
  clock: userChanged,
  target: $user,
});

sample({
  clock: logout,
  target: authApi.logoutFx,
});

sample({
  clock: loginFormPatched,
  source: $loginForm,
  fn: (form, patch) => ({ ...form, ...patch }),
  target: $loginForm,
});
sample({
  clock: signupFormPatched,
  source: $signupForm,
  fn: (form, patch) => ({ ...form, ...patch }),
  target: $signupForm,
});

sample({
  clock: loginRequested,
  source: $loginForm,
  target: authApi.loginFx,
});

sample({
  clock: oauthRequested,
  target: authApi.oauthFx,
});

// PocketBase's bare 400 "Failed to authenticate." is a wrong password, or an account made with
// Google that has none (#130) — say both, and where to go from there
const badCredentials = (e: Error) =>
  e instanceof ClientResponseError &&
  e.status === 400 &&
  !Object.keys(e.response.data ?? {}).length;

sample({
  clock: authApi.loginFx.failData,
  source: t,
  fn: (t, e) => (badCredentials(e) ? t.badCredentials : pbErrorMessage(e, "email", "password")),
  target: $loginErr,
});

// the link goes to the address typed in the form; the browser can't check an empty field here,
// since the button isn't the form's submit
sample({
  clock: resetRequested,
  source: { f: $loginForm, t },
  filter: ({ f }) => !f.email.trim(),
  fn: ({ t }) => t.resetNeedsEmail,
  target: $loginErr,
});
sample({
  clock: resetRequested,
  source: $loginForm,
  filter: (f) => Boolean(f.email.trim()),
  fn: (f) => f.email.trim(),
  target: authApi.requestResetFx,
});
sample({
  clock: authApi.requestResetFx.done,
  fn: ({ params }) => params,
  target: $resetSent,
});
sample({
  clock: authApi.requestResetFx.failData,
  fn: (e) => pbErrorMessage(e, "email"),
  target: $loginErr,
});
sample({
  clock: authApi.oauthFx.failData,
  source: t,
  fn: (t, e: Error) => t.loginFailed(e.message),
  target: $loginErr,
});

// the browser checks each field on its own; only the pair is left to check here
const passwordsMatch = (f: SignupForm) => f.password === f.confirm;

sample({
  clock: registerRequested,
  source: { f: $signupForm, t },
  fn: ({ f, t }) => (passwordsMatch(f) ? "" : t.passwordsMismatch),
  target: $registerErr,
});
sample({
  clock: registerRequested,
  source: $signupForm,
  filter: passwordsMatch,
  fn: ({ email, password, name }) => ({ email, password, name }),
  target: authApi.registerFx,
});

sample({
  clock: authApi.registerFx.done,
  fn: () => undefined,
  target: registered,
});

sample({
  clock: authApi.registerFx.failData,
  fn: (e) => pbErrorMessage(e, "email", "password"),
  target: $registerErr,
});

// a reset clears the error only once it goes out: on the same clock as resetNeedsEmail it would
// race it
reset({ clock: [loginRequested, oauthRequested, authApi.requestResetFx], target: $loginErr });
reset({ clock: [loginRequested, oauthRequested, resetRequested], target: $resetSent });
