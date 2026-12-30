import test from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import {
  market,
  profit,
  initial,
  validState,
  validQuote,
  makeCar,
  tokens,
  featured,
} from "../src/domain.ts";
import { recognize } from "../src/recognize.ts";
const cars = JSON.parse(gunzipSync(readFileSync("public/catalog.gz"))).map(
  makeCar,
);
test("unique editions and full home selection", () => {
  assert.equal(new Set(cars.map((c) => c.id)).size, cars.length);
  assert.ok(cars.length >= 12000);
  assert.ok(
    featured.every((sku) => cars.some((c) => c.year === 2025 && c.sku === sku)),
  );
});
test("Cyrillic and partial search", () =>
  assert.ok(
    cars.filter((c) =>
      tokens("ниссан скайлайн").every((t) => c.hay.includes(t)),
    ).length > 40,
  ));
test("catalog SKU outranks text for multiple packages", () => {
  const found = recognize("FERRARI F40\nHYWS9\nNISSAN SKYLINE\nHYYO04", cars);
  assert.deepEqual(found.map((r) => r[0].sku).sort(), ["HYW59", "HYY04"]);
  assert.deepEqual(recognize("Nothing at all", cars), []);
});
test("costs, commission and inverse calculations", () => {
  const p = profit(25000, 50000, 10, 3000, 30);
  assert.equal(p.net, 17000);
  assert.equal(p.roi.toFixed(1), "60.7");
  assert.equal(p.max, 31615);
  assert.ok(profit(25000, p.even, 10, 3000, 30).net >= 0);
  assert.ok(profit(25000, p.target, 10, 3000, 30).roi >= 30);
  assert.equal(profit(0, 0, 0, 0, 0).roi, 0);
});
const cond = "В упаковке";
const row = (price, url = "", date = "2026-01-03", city = "Москва") => ({
  price,
  car: "abc",
  city,
  url,
  id: String(price),
  date,
  condition: cond,
  source: "Test",
});
test("deduplicate links, skip old and shop prices, filter by city and condition", () => {
  const q = [
    row(100, "https://example.org/a?ref=2", "2026-01-01"),
    row(500, "https://example.org/a"),
    row(600),
    row(700),
    row(200, "", "2025-03-01"),
    row(2000, "", "2026-01-01", "Омск"),
    { ...row(50), store: true },
    { ...row(60), condition: "Без упаковки" },
  ];
  const m = market(q, "abc", cond, "Москва", "2026-01-05");
  assert.equal(m.median, 600);
  assert.equal(m.min, 500);
  assert.equal(m.max, 700);
  assert.ok(m.reliable);
  assert.ok(!market(q, "abc", cond, "", "2026-01-05").reliable);
  assert.ok(!market(q, "abc", cond, "Москва", "2026-03-05").reliable);
  assert.ok(!market([], "abc", cond, "").reliable);
});
test("backup validation and unsafe links", () => {
  assert.ok(validState(initial()));
  assert.ok(!validQuote(row(-2)));
  assert.ok(!validQuote(row(22, "javascript:alert(1)")));
  assert.ok(!validState({ ...initial(), items: [{}] }));
});

test("cropped names keep plausible variants without completing partial product codes", () => {
  const skyline = recognize("SAN SKY", cars).flat();
  assert.ok(skyline.some((c) => c.name.includes("Skyline")));
  assert.ok(skyline.every((c) => c.name.toLowerCase().includes("san sky")));
  assert.deepEqual(recognize("HYW5", cars), []);
  assert.deepEqual(recognize("wheels mattel china", cars), []);
  assert.deepEqual(recognize("xxxx yyyy", cars), []);
  assert.ok(
    recognize("F40 COMPET", cars)
      .flat()
      .some((c) => c.sku === "HYW59"),
  );
});
test("small captions with OCR noise and missing manufacturer letters", () => {
  for (const caption of [
    "Nossan skyline gr34 X McQuee",
    "Nessan skylhne",
    "Nissan sky",
    "ниссан скай",
    "san sky",
    "Skyline gt-r",
  ]) {
    const top = recognize(caption, cars)[0]?.[0];
    assert.ok(top?.name.includes("Skyline"), caption + " -> " + top?.name);
    if (caption.includes("34")) assert.ok(top.name.includes("34"));
  }
  for (const word of [
    "Nissan",
    "premium",
    "Made in Malaysia",
    "HYW5",
    "2025",
    "HOT WHEELS",
    "O melhor presente den",
  ])
    assert.equal(recognize(word, cars).length, 0, word);
  assert.equal(recognize("HYW 59", cars)[0][0].sku, "HYW59");
});
