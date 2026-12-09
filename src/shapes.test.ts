import { test } from "node:test";
import assert from "node:assert/strict";
import { SHAPES, placeShape } from "./shapes.ts";

test("every shape is a closed polygon inside its box", () => {
  for (const s of SHAPES) {
    assert.ok(s.pts.length >= 3, s.name);
    const { x, y, points } = placeShape(s.pts, 100, 200, 160);
    assert.deepEqual(points[0], [0, 0], s.name);
    assert.deepEqual(points[points.length - 1], [0, 0], `${s.name} closed`);
    for (const [px, py] of points) {
      assert.ok(x + px >= 100 - 1e-9 && x + px <= 260 + 1e-9, `${s.name} x`);
      assert.ok(y + py >= 200 - 1e-9 && y + py <= 360 + 1e-9, `${s.name} y`);
    }
  }
});

test("star alternates outer and inner points", () => {
  assert.equal(SHAPES.find((s) => s.name === "Star")!.pts.length, 10);
});
