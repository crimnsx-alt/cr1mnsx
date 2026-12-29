import fs from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
const rows = JSON.parse(gunzipSync(fs.readFileSync("public/catalog.gz")));
const xml = process.argv[2]
  ? fs.readFileSync(process.argv[2], "utf8")
  : await fetch("https://hotwheelsdb.com/sitemap.xml", {
      signal: AbortSignal.timeout(60000),
    }).then((r) => r.text());
const slug = (s) =>
  s
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const base = (s) => s.replace(/-\d+(st|nd|rd|th)-color(?:-zamac)?$/, "");
const compact = (s) => base(s).replace(/-/g, "");
const photos = new Map(),
  same = new Map(),
  ids = new Map();
for (const x of xml.split("</url>")) {
  let path = x.match(
      /<loc>https:\/\/hotwheelsdb.com\/vehicles\/([a-z0-9-]+)<\/loc>/,
    )?.[1],
    image = x.match(
      /<image:loc>https:\/\/hotwheelsdb.com\/images\/([a-z0-9-]+)\.webp<\/image:loc>/,
    )?.[1];
  if (!path || !image) continue;
  let m = path.match(/^(.+)-((?:19[6-9]|20[0-2])\d)(?:-(.*))?$/);
  if (!m) continue;
  let [, model, year, suffix] = m;
  if (suffix) ids.set(year + "-" + suffix.split("-").at(-1), path);
  photos.set(path, image);
  let k = compact(model);
  if (!same.has(k)) same.set(k, []);
  same.get(k).push([path, +year]);
}
if (photos.size < 10000) throw Error("Image index incomplete");
const out = {},
  unknown = [];
const supplements = JSON.parse(fs.readFileSync("scripts/supplements.json"));
const equivalents = {
  "1997-17965-Mainline": "talbot-lago-1998",
  "1997-12362-Mainline": "oshkosh-cement-mixer-1995",
  "1997-13340-Mainline": "camaro-convertible-1995",
  "1984-2855-Mainline": "space-van-1979",
  "1977-9204-Mainline": "porsche-917-1977",
};
let counts = [0, 0, 0, 0];
const models = new Map();
for (let [id, name, sku, year] of rows) {
  const k = slug(name) + "-" + year;
  models.set(k, (models.get(k) || 0) + 1);
}
for (let [id, name, sku, year, series, kind, color, img] of rows) {
  const n = slug(name),
    k = n + "-" + year;
  let path = ids.get(year + "-" + sku.toLowerCase()),
    quality = 0;
  if (!path && photos.has(k)) {
    path = k;
    quality = models.get(k) === 1 ? 0 : 1;
  }
  const supplement = supplements[id];
  if (supplement && (!path || quality > supplement[2])) {
    out[id] = supplement;
    counts[supplement[2]]++;
    continue;
  }
  if (!path && photos.has(equivalents[id])) {
    path = equivalents[id];
    quality = path.endsWith("-" + year) ? 1 : 2;
  }
  const options = same.get(compact(n)) || [];
  if (!path && options.length) {
    const closest = options
      .slice()
      .sort((a, b) => Math.abs(a[1] - year) - Math.abs(b[1] - year))[0];
    path = closest[0];
    quality = closest[1] === year ? 1 : 2;
  }
  if (!path) {
    unknown.push([id, name, img]);
    counts[3]++;
    continue;
  }
  counts[quality]++;
  out[id] = [photos.get(path), path, quality];
}
console.log("Photo index: edition, body/year, body, missing", counts);
if (unknown.length)
  throw Error(
    "Missing photo references: " +
      unknown
        .slice(0, 5)
        .map((x) => x[0])
        .join(", "),
  );
fs.writeFileSync(
  "public/photos.gz",
  gzipSync(JSON.stringify(out), { level: 9 }),
);
