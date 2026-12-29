import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { validQuote } from "../src/domain.ts";
const url = process.env.PRICE_SOURCE_URL;
if (!url) {
  console.log("No external feed configured. Existing prices preserved.");
  process.exit(0);
}
if (new URL(url).protocol !== "https:") throw Error("HTTPS required");
const token = process.env.PRICE_SOURCE_TOKEN;
const response = await fetch(url, {
  headers: token ? { Authorization: "Bearer " + token } : {},
  redirect: "error",
  signal: AbortSignal.timeout(30000),
});
if (!response.ok) throw Error("Feed unavailable");
const data = await response.json(),
  ids = new Set(
    JSON.parse(gunzipSync(readFileSync("public/catalog.gz"))).map(
      (row) => row[0],
    ),
  );
if (
  !Array.isArray(data) ||
  !data.length ||
  !data.every(
    (q) => validQuote(q) && ids.has(q.car) && q.url && !new URL(q.url).search,
  )
)
  throw Error("Invalid public price list");
const prior = JSON.parse(readFileSync("public/prices.json"));
const dedupe = new Map();
for (const x of prior.concat(data)) {
  const {
    id,
    car,
    source,
    url,
    price,
    date,
    city,
    condition,
    store,
    available,
  } = x;
  dedupe.set(JSON.stringify([car, condition, url, date]), {
    id,
    car,
    source,
    url,
    price,
    date,
    city,
    condition,
    store: !!store,
    available: !!available,
  });
}
writeFileSync(
  "public/prices.json",
  JSON.stringify(
    [...dedupe.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-30000),
  ),
);
