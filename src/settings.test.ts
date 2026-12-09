import { test } from "node:test";
import assert from "node:assert/strict";
import { keyCombo, resolveTheme, textOn, DEFAULTS, YELLOW } from "./settings.ts";

const ev = (o: Partial<Parameters<typeof keyCombo>[0]>) => ({ ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, key: "", code: "", ...o });

test("key combos are named the same way they are shown", () => {
  assert.equal(keyCombo(ev({ ctrlKey: true, shiftKey: true, key: "C", code: "KeyC" })), "Ctrl+Shift+C");
  assert.equal(keyCombo(ev({ altKey: true, key: "1", code: "Digit1" })), "Alt+1");
  assert.equal(keyCombo(ev({ key: "F2", code: "F2" })), "F2");
  assert.equal(keyCombo(ev({ ctrlKey: true, key: "Control", code: "ControlLeft" })), "");
});

test("button text stays readable on the accent", () => {
  assert.equal(textOn(YELLOW), "#1e1e1e");
  assert.equal(textOn("#000000"), "#ffffff");
  assert.equal(textOn("#1d4ed8"), "#ffffff");
});

test("presets are yellow, custom uses its own colours", () => {
  assert.deepEqual(resolveTheme(DEFAULTS), { mode: "light", accent: YELLOW });
  assert.deepEqual(resolveTheme({ ...DEFAULTS, theme: "dark" }), { mode: "dark", accent: YELLOW });
  assert.deepEqual(resolveTheme({ ...DEFAULTS, theme: "custom", customMode: "light", customAccent: "#22c55e" }), { mode: "light", accent: "#22c55e" });
});
