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

import { trackPoint, pricePositions, holdMs } from "../src/tracking.ts";
test("price survives repeated reads, holds through glare, then expires on loss", () => {
  const pixels = Uint8Array.from(
    { length: side * side },
    (_, i) => (i * 31 + i * i) % 255,
  );
  const t = trackPoint(pixels, { x: 0.5, y: 0.5 }, 0);
  assert.ok(t.update(pixels, 12000));
  const blank = new Uint8Array(side * side);
  assert.ok(t.update(blank, 13500));
  assert.equal(t.lost, true);
  assert.ok(t.update(pixels, 14000));
  assert.equal(t.lost, false);
  assert.equal(t.update(blank, 14000 + holdMs + 1), false);
});
test("nearby price labels stay on screen and out of each other's way", () => {
  const p = pricePositions(
    [
      { x: 0.02, y: 0.02 },
      { x: 0.1, y: 0.03 },
      { x: 0.95, y: 0.98 },
      { x: 0.93, y: 0.98 },
    ],
    360,
    810,
    90,
    246,
  );
  p.forEach((v, i) => {
    assert.ok(v.x >= 62 && v.x <= 298 && v.y >= 90 && v.y <= 564);
    assert.ok(
      p
        .slice(0, i)
        .every((b) => Math.abs(b.x - v.x) >= 114 || Math.abs(b.y - v.y) >= 47),
    );
  });
});

import { strips } from "../src/label-strips.ts";
test("small text isolation finds slanted rows and ignores empty backgrounds", () => {
  const w = 400,
    h = 280,
    rgba = new Uint8ClampedArray(w * h * 4).fill(230);
  assert.deepEqual(strips(rgba, w, h), []);
  for (const y of [65, 170]) {
    for (let x = 50; x < 195; x += 6) {
      for (let v = -4; v <= 4; v++)
        for (let u = 0; u < 3; u++) {
          const start =
            ((y + v - Math.round((x - 120) * 0.05)) * w + x + u) * 4;
          rgba.fill(30, start, start + 3);
        }
    }
  }
  const found = strips(rgba, w, h);
  assert.equal(found.length, 2);
  for (const y of [65, 170])
    assert.ok(found.some((r) => Math.abs(r.y - y) < 6 && r.slope < -0.02));
});
