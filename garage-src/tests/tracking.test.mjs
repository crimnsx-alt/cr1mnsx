import test from "node:test";
import assert from "node:assert/strict";
import { side, tracker, visibleRect } from "../src/tracking.ts";

test("the visible sensor crop is centered when rotating between portrait and landscape", () => {
  assert.deepEqual(visibleRect(1920, 1080, 2 / 3), {
    x: 600,
    y: 0,
    width: 720,
    height: 1080,
  });
  assert.deepEqual(visibleRect(1080, 1920, 1.5), {
    x: 0,
    y: 600,
    width: 1080,
    height: 720,
  });
});

test("follow a label across frames with exposure changes, reject a blank scene", () => {
  const label = (x, y, bg) => {
    const image = new Uint8Array(side * side).fill(bg);
    for (let j = -8; j <= 8; j++)
      for (let i = -9; i <= 9; i++) {
        if (i < -5 || j > 4 || i === 2 || i === 3)
          image[(y + j) * side + x + i] = bg - 100;
      }
    return image;
  };
  const follow = tracker(label(72, 72, 200), { x: 0.5, y: 0.5 });
  for (const [x, y] of [
    [78, 69],
    [82, 61],
    [91, 57],
  ]) {
    const p = follow(label(x, y, 165));
    assert.ok(Math.abs(p.x * side - x) <= 1 && Math.abs(p.y * side - y) <= 1);
  }
  assert.equal(follow(new Uint8Array(side * side).fill(210)), undefined);
});
