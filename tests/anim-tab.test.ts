// The Animation tab is for development builds only: a production build never opens it.
import { test, expect, vi, afterEach } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const load = async (dev: boolean) => {
  vi.stubEnv("DEV", dev);
  vi.resetModules();
  return import("../src/lib/modules/editor/model/ui.model");
};

test("a development build opens the Animation tab", async () => {
  const ui = await load(true);

  expect(ui.ANIMATION_TAB).toBe(true);
  ui.rightPanelSet("anim");
  expect(ui.$rightPanel.getState()).toBe("anim");
});

test("a production build refuses it, and the other tabs still open", async () => {
  const ui = await load(false);

  expect(ui.ANIMATION_TAB).toBe(false);
  ui.rightPanelSet("anim");
  expect(ui.$rightPanel.getState()).toBe("props");
  ui.rightPanelSet("sim");
  expect(ui.$rightPanel.getState()).toBe("sim");
  ui.rightPanelSet("anim");
  expect(ui.$rightPanel.getState()).toBe("sim");
});
