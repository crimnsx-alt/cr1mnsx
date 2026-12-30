import test from "node:test";
import assert from "node:assert/strict";
import { cosine, candidates } from "../src/vision/matches.ts";

test("visual similarity handles zero vectors and different dimensions", () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.equal(cosine([0, 0], [0, 0]), 0);
  assert.equal(cosine([1], [1, 2]), 0);
});
test("unrelated visual matches are rejected and multiple photos do not duplicate models", () => {
  assert.deepEqual(candidates([{ id: "a", score: 0.6 }]), []);
  assert.deepEqual(
    candidates([
      { id: "a", score: 0.9 },
      { id: "a", score: 0.95 },
      { id: "b", score: 0.89 },
      { id: "bad", score: NaN },
    ]),
    [
      { id: "a", score: 0.95 },
      { id: "b", score: 0.89 },
    ],
  );
});

test("half-image crops cover edges and remain in bounds for portrait and landscape photos", async () => {
  const { cropBounds, referenceRegions } =
    await import("../src/vision/matches.ts");
  assert.deepEqual(cropBounds("left", 800, 400), [0, 0, 399, 399]);
  assert.deepEqual(cropBounds("right", 800, 400), [400, 0, 799, 399]);
  assert.deepEqual(cropBounds("top", 400, 800), [0, 0, 399, 399]);
  assert.deepEqual(cropBounds("bottom", 400, 800), [0, 400, 399, 799]);
  for (const [w, h] of [
    [1, 1],
    [401, 799],
    [800, 400],
  ]) {
    for (const region of referenceRegions) {
      const [x0, y0, x1, y1] = cropBounds(region, w, h);
      assert.ok(x0 >= 0 && y0 >= 0 && x1 < w && y1 < h && x1 >= x0 && y1 >= y0);
    }
  }
});
test("partial query can match a reference half even if the whole photo does not match", async () => {
  const { compareViews } = await import("../src/vision/matches.ts");
  const match = compareViews(
    [{ region: "full", vector: [1, 0] }],
    [
      { region: "full", vector: [0, 1] },
      { region: "left", vector: [1, 0] },
    ],
  );
  assert.deepEqual(candidates([{ id: "car", ...match }]), [
    { id: "car", score: 1, partial: true },
  ]);
  assert.deepEqual(candidates([{ id: "car", score: 0.9, partial: true }]), []);
});
test("weak fragment must not suppress an accepted whole-image match", async () => {
  const { compareViews } = await import("../src/vision/matches.ts");
  const vector = (cos) => [cos, Math.sqrt(1 - cos * cos)];
  const match = compareViews(
    [{ region: "full", vector: [1, 0] }],
    [
      { region: "full", vector: vector(0.89) },
      { region: "left", vector: vector(0.909) },
    ],
  );
  assert.equal(match.partial, undefined);
  assert.ok(candidates([{ id: "car", ...match }]).length);
});

test("quick comparison tolerates lighting changes but rejects blank or rearranged details", async () => {
  const { similarity } = await import("../src/vision/quick.ts");
  const grid = (value) =>
    new Uint8ClampedArray(
      Array.from({ length: 400 }, (_, i) => [
        value(i),
        value(i),
        value(i),
        255,
      ]).flat(),
    );
  const sample = grid((i) => i % 200);
  assert.ok(
    similarity(
      sample,
      grid((i) => (i % 200) + 10),
    ) > 0.935,
  );
  assert.ok(
    similarity(
      sample,
      grid((i) => 200 - (i % 200)),
    ) < 0.935,
  );
  assert.equal(
    similarity(
      grid(() => 145),
      grid(() => 145),
    ),
    0,
  );
});
