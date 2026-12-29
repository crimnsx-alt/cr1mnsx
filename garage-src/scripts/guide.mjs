// Public, carded US estimates. Match before rounding and converting to RUB.
import fs from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { load } from "cheerio";
import { setTimeout as delay } from "node:timers/promises";
const sources = JSON.parse(fs.readFileSync("scripts/sources.json"));
const fromDisk = process.argv[2];
const now = new Date().toISOString().slice(0, 10);
const file = "public/guide.gz";
const read = (f) => JSON.parse(gunzipSync(fs.readFileSync(f)));
const prior = !fromDisk && fs.existsSync(file) ? read(file) : null;
const rows = read("public/catalog.gz");
const tidy = (s) => s.replace(/\s+/g, " ").trim();
const norm = (s) =>
  s
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(?:19|20)(\d\d)\b/g, "$1")
    .replace(/volkswagen/g, "vw")
    .replace(/chevrolet/g, "chevy")
    .replace(/\(\d+(?:st|nd|rd|th) color[^)]*\)/g, "")
    .replace(/[^a-z0-9]/g, "");
const hue = (s) =>
  (s
    .toLowerCase()
    .replace(/grey/g, "gray")
    .replace(/rosso/g, "red")
    .replace(/giallo/g, "yellow")
    .replace(/bianco/g, "white")
    .replace(/nero/g, "black")
    .match(
      /\b(red|white|black|green|blue|gray|gold|silver|orange|yellow|purple|pink|magenta|aqua|brown|teal|maroon|chrome|zamac|tan|beige|lime|turquoise)\b/,
    ) || [])[0] || "";
const isSTH = (s) =>
  /super\s*(th|treasure)|\bsth\b|\$uper\b|spectraflame.+(?:rr|real riders)/i.test(
    s,
  );
const isTH = (s) => /treasure hunt|\bth\b|t-hunt/i.test(s);
const median = (values) => {
  let sorted = values.slice().sort((a, b) => a - b);
  return Math.round(
    (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2,
  );
};
const pennies = (s) =>
  Math.round(
    Number(s.replaceAll(",", "").match(/\$\s*(\d+(?:\.\d{1,2})?)/)?.[1]) * 100,
  );
async function get(url) {
  const r = await fetch(url, {
    headers: {
      "User-Agent": "HW-Garage/1.1 (+https://github.com/crimnsx-alt/cr1mnsx)",
    },
    signal: AbortSignal.timeout(25000),
  });
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.text();
}
let fx = prior?.fx;
try {
  const xml = fromDisk
    ? fs.readFileSync(fromDisk + "/cbr.out", "utf8")
    : await get("https://www.cbr.ru/scripts/XML_daily.asp");
  const block = xml.match(/<CharCode>USD<\/CharCode>([^]*?)<\/Valute>/)[1];
  const rate =
    Number(block.match(/<Value>([\d,]+)<\/Value>/)[1].replace(",", ".")) /
    Number(block.match(/<Nominal>(\d+)<\/Nominal>/)[1]);
  const date = xml
    .match(/<ValCurs Date="([\d.]+)"/)[1]
    .split(".")
    .reverse()
    .join("-");
  if (rate > 0 && Number.isFinite(rate) && (!fx || date >= fx.date))
    fx = { date, rate };
} catch (e) {
  console.warn("CBR unavailable", e.message);
}
if (!fx) throw Error("No official rate");
const records = {},
  dates = { ...prior?.dates },
  observed = { ...prior?.observed };
function parse(key, html) {
  const h = load(html, { xml: { xmlMode: false } });
  const groups = [];
  const date = tidy(h("main").text()).match(
    /Updated\s+([A-Z][a-z]+ \d{1,2}, 20\d\d)/,
  )?.[1];
  const year = Number(key.slice(-4));
  const premium = /^p|^bl/.test(key);
  const pageCars = rows.filter((r) =>
    key === "old"
      ? r[3] >= 1977 && r[3] <= 1989
      : key[0] === "c"
        ? r[3] >= 1990 &&
          r[3] <= 1999 &&
          Math.floor(Number(r[8]) / 100) === +key.slice(1)
        : r[3] === year &&
          (premium
            ? r[4].startsWith(
                key.startsWith("po")
                  ? "Pop Culture"
                  : key.startsWith("bl")
                    ? "Boulevard"
                    : "Car Culture",
              )
            : r[5] !== "Premium"),
  );
  const choices = new Map();
  function push(r, price, quality) {
    if (!price || !Number.isSafeInteger(price) || price < 25 || price > 1000000)
      return;
    let v = choices.get(r[0]);
    if (!v || v.quality > quality)
      choices.set(r[0], { quality, values: [price] });
    else if (v.quality === quality) v.values.push(price);
  }
  for (const tr of h("tr").toArray()) {
    let el = h(tr),
      text = tidy(el.text());
    if (el.hasClass("hg-row")) {
      const price = pennies(el.find(".hg-price-pill").text());
      if (!price) continue;
      const sub = tidy(el.find(".hg-series-sub").text()),
        sku = sub.match(/\b[A-Z]{1,3}\d{2,4}$/)?.[0];
      const name = norm(el.find(".hg-casting-name").text()),
        col = hue(sub.split("•").at(-1) || ""),
        no = Number(el.find(".hg-col-num").text().trim());
      for (let r of pageCars) {
        if (sku) {
          if (
            sku === r[2] &&
            (premium || !+r[8] || +r[8] === no) &&
            (r[5] === "STH") === isSTH(text)
          )
            push(r, price, 0);
          continue;
        }
        if (!name || name !== norm(r[1])) continue;
        if (premium) {
          const label = norm(r[4].split("·").at(-1));
          if (label.length > 3 && !norm(sub).includes(label)) continue;
          if (no === 0 && !/black|chase|spectraflame|gold/i.test(r[6]))
            continue;
          if (col && hue(r[6]) && col !== hue(r[6])) continue;
          const same = pageCars.filter(
            (c) => norm(c[1]) === name && r[4] === c[4],
          );
          if (same.length > 1 && (!col || !hue(r[6]))) continue;
          push(r, price, 1);
        } else if (
          +r[8] === no &&
          isSTH(text) === (r[5] === "STH") &&
          (r[5] === "STH" || isTH(text) === (r[5] === "TH"))
        )
          push(r, price, col && col === hue(r[6]) ? 1 : 2);
      }
      continue;
    }
    if (!/\$\s*\d/.test(text)) continue;
    const head = tidy(el.clone().find("ul,ol").remove().end().text()).split(
      "$",
    )[0];
    const num = head.match(/^(?:#|(?:19|20)\d\d\s*[-–#]\s*)(\d+)/)?.[1];
    const options = el
      .find("li")
      .toArray()
      .map((x) => tidy(h(x).text()))
      .filter((x) => x.includes("$"));
    if (!options.length) options.push(text);
    for (let r of pageCars) {
      if (
        !premium &&
        !(year < 1970) &&
        key !== "old" &&
        (!num || Number(num) !== Number(r[8]))
      )
        continue;
      if (key === "old" && !head.includes(String(r[3]))) continue;
      let car = norm(r[1]);
      let title = norm(head.replace(/^(#|(?:19|20)\d\d\s*[-–#]\s*)\d+/, ""));
      if (
        !car ||
        !(title.startsWith(car) || (car.length >= 6 && title.includes(car)))
      )
        continue;
      for (let opt of options) {
        let desc = opt.split(/\$\s*\d/)[0];
        if (!premium) {
          if ((r[5] === "STH") !== isSTH(desc)) continue;
          if (r[5] !== "STH" && isTH(head + " " + desc) !== (r[5] === "TH"))
            continue;
        }
        if (/error|prototype|unreleased|signed|short card/i.test(desc))
          continue;
        let col = hue(desc),
          wanted = hue(r[6]);
        let sameColor = col && wanted && col === wanted;
        let generic = options.length === 1 && (!col || sameColor);
        push(r, pennies(opt), sameColor || generic ? 1 : 2);
      }
    }
  }
  for (const [id, v] of choices) {
    const diff = new Set(v.values).size > 1;
    groups.push([id, [median(v.values), key, diff ? 2 : v.quality]]);
  }
  if (groups.length) {
    dates[key] = now;
    if (date && Number.isFinite(Date.parse(date)))
      observed[key] = new Date(date + " UTC").toISOString().slice(0, 10);
  }
  return groups;
}
let changes = 0,
  problems = 0;
for (const [key, url] of Object.entries(sources)) {
  // Refresh the two newest years and rotate older lists to keep the request rate low.
  const recent = ["m2026", "m2025", "p2026", "p2025"].includes(key);
  if (
    !fromDisk &&
    prior &&
    !recent &&
    Math.floor(Date.now() / 86400000) % 7 !==
      Object.keys(sources).indexOf(key) % 7
  )
    continue;
  try {
    if (!fromDisk) await delay(2200);
    const html = fromDisk
      ? fs.readFileSync(fromDisk + "/hg/" + key + ".html", "utf8")
      : await get(url);
    const parsed = parse(key, html);
    if (parsed.length) changes++;
    for (let [id, v] of parsed) records[id] = v;
  } catch (e) {
    problems++;
    console.warn(key, e.message);
    if (/429|403/.test(e.message)) break;
  }
}
for (const [id, row] of Object.entries(prior?.quotes || {}))
  if (!records[id]) records[id] = row;
const data = {
  fx,
  sources,
  dates,
  observed,
  quotes: Object.fromEntries(
    Object.entries(records).sort(([a], [b]) => a.localeCompare(b)),
  ),
};
if (Object.keys(records).length < 2500)
  throw Error("Abnormally small price feed");
fs.writeFileSync(file, gzipSync(JSON.stringify(data), { level: 9 }));
console.log(
  fx,
  changes,
  "price lists refreshed, failed",
  problems,
  "matched",
  Object.keys(records).length,
);
console.log(
  [0, 1, 2].map((n) => Object.values(records).filter((x) => x[2] === n).length),
);
if (!changes && !fromDisk) console.warn("Kept previously checked guide prices");
