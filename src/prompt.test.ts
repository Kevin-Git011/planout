// Run: npm test  (Node's built-in test runner, no extra deps)
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPrompt, needsSnapshot, type El } from "./prompt.ts";

// Two sticky notes (rectangle + bound text) joined by an arrow, plus a note outside the selection.
const elements: El[] = [
  { id: "noteA", type: "rectangle", boundElements: [{ id: "tA", type: "text" }, { id: "arr1", type: "arrow" }] },
  { id: "tA", type: "text", text: "Miner", originalText: "Miner", containerId: "noteA" },
  { id: "noteB", type: "rectangle", boundElements: [{ id: "tB", type: "text" }, { id: "arr1", type: "arrow" }, { id: "arr2", type: "arrow" }] },
  { id: "tB", type: "text", text: "Cave\nboss", originalText: "Cave boss", containerId: "noteB" },
  { id: "arr1", type: "arrow", startBinding: { elementId: "noteA" }, endBinding: { elementId: "noteB" } },
  { id: "noteC", type: "rectangle", boundElements: [{ id: "tC", type: "text" }, { id: "arr2", type: "arrow" }] },
  { id: "tC", type: "text", text: "Deep biome", containerId: "noteC" },
  { id: "arr2", type: "arrow", startBinding: { elementId: "noteB" }, endBinding: { elementId: "noteC" } },
  { id: "pen", type: "freedraw" },
  { id: "gone", type: "text", text: "deleted", isDeleted: true },
];

test("two notes joined by an arrow", () => {
  const out = buildPrompt({
    board: "one-block",
    elements,
    // Excalidraw selects the labels together with their shapes.
    selectedIds: ["noteA", "tA", "noteB", "tB", "gone"],
    instruction: " make the boss scarier ",
  });
  assert.equal(
    out,
    [
      "[Board: one-block] file: boards/one-block.board.json",
      "Selected:",
      '- #noteA (rectangle): "Miner"',
      '- #noteB (rectangle): "Cave boss"',
      "Connected:",
      "- #noteA → #noteB (arrow #arr1)",
      '- #noteB → #noteC "Deep biome" (arrow #arr2)',
      "Request: make the boss scarier",
      "Only read/edit the items above unless you need more context.",
    ].join("\n"),
  );
});

test("sketch adds the snapshot path", () => {
  assert.ok(needsSnapshot(elements.find((e) => e.id === "pen")!));
  const out = buildPrompt({ board: "b", elements, selectedIds: ["pen"], instruction: "x", sketch: "boards/b/snapshots/s.png" });
  assert.match(out, /- #pen \(freedraw\):\n/);
  assert.match(out, /Sketch: boards\/b\/snapshots\/s\.png/);
  assert.doesNotMatch(out, /Connected:/);
});

test("menu shapes show their shape name", () => {
  const hex: El = { id: "hex", type: "line", customData: { shape: "Hexagon" } };
  assert.match(buildPrompt({ board: "b", elements: [hex], selectedIds: ["hex"], instruction: "x" }), /- #hex \(Hexagon\):/);
});

test("selected arrow lists its ends", () => {
  const out = buildPrompt({ board: "b", elements, selectedIds: ["arr2"], instruction: "x" });
  assert.match(out, /- #arr2 \(arrow\): #noteB → #noteC/);
  assert.match(out, /- #noteB "Cave boss" → #noteC "Deep biome" \(arrow #arr2\)/);
});
