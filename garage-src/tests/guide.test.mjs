import test from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { makeCar } from "../src/domain.ts";
import {
  estimateIndex,
  usable,
  asRub,
  rounded,
  photoUrl,
  photoCredit,
} from "../src/guide.ts";
const read = (f) => JSON.parse(gunzipSync(readFileSync("public/" + f + ".gz")));
const cars = read("catalog").map(makeCar),
  guide = read("guide"),
  photos = read("photos");
const values = estimateIndex(cars, guide);
test("every release has a photo reference and known source", () => {
  for (const c of cars) {
    const ref = photos[c.id];
    assert.ok(ref, c.id);
    assert.ok([0, 1, 2].includes(ref[2]));
    const url = new URL(photoUrl(ref)),
      credit = new URL(photoCredit(ref).url);
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, credit.hostname);
    assert.ok(
      [
        "hotwheelsdb.com",
        "www.hwcgarage.com",
        "www.southtexasdiecast.com",
      ].includes(url.hostname),
    );
    assert.doesNotMatch(url.href, /undefined|null|[?&#]/);
  }
});
test("USD cents to kopecks, with display rounded to whole rubles", () => {
  assert.equal(asRub(800, 81.9726), 65578);
  assert.equal(rounded(65578), "656 ₽");
  assert.equal(asRub(800, 90), 72000);
});
test("complete guide, with separate group statistics and linked source prices", () => {
  assert.equal(values.size, cars.length);
  assert.ok(Object.keys(guide.quotes).length > 8000);
  assert.match(guide.fx.date, /^\d{4}-\d{2}-\d{2}$/);
  for (const c of cars) {
    const e = values.get(c.id);
    assert.ok(Number.isSafeInteger(e.amount) && e.amount > 0);
    assert.match(e.source, /^https:\/\/www\.hallsguide\.com\//);
    if (e.grade >= 3 || e.flag) assert.equal(usable(e), 0);
    if (e.grade >= 4) assert.ok(e.sample >= 5);
    if (e.grade < 3)
      assert.equal(e.amount, asRub(guide.quotes[c.id][0], guide.fx.rate));
  }
});
test("related releases do not leak across rarity classes or into the calculator", () => {
  const base = { name: "Car", series: "Test", year: 2025, kind: "Mainline" };
  const set = [
    { ...base, id: "a" },
    { ...base, id: "b" },
    { ...base, id: "c", kind: "STH" },
    { ...base, id: "d", name: "Outlier" },
  ];
  const example = {
    ...guide,
    fx: { rate: 90, date: "2026-03-26" },
    quotes: { a: [800, "m2025", 0], d: [10000, "m2025", 0] },
  };
  const m = estimateIndex(set, example);
  assert.equal(usable(m.get("a")), 72000);
  assert.equal(m.get("b").amount, 72000);
  assert.equal(usable(m.get("b")), 0);
  assert.equal(m.has("c"), false);
  assert.equal(usable(m.get("d")), 0);
  assert.equal(
    estimateIndex(set, { ...example, fx: { ...example.fx, rate: 88 } }).get("a")
      .amount,
    70400,
  );
});
