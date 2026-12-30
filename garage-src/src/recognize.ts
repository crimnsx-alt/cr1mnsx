import { norm, tokens, type Car } from "./domain.ts";
type Entry = { n: string; compact: string; parts: string[]; cars: Car[] };
const indexes = new WeakMap<Car[], ReturnType<typeof buildIndex>>();
function buildIndex(db: Car[]) {
  const names = new Map<string, Entry>();
  const bySku = new Map<string, Car[]>();
  const grams = new Map<string, Set<Entry>>();
  for (const car of db) {
    const sku = car.sku.toLowerCase();
    if (!bySku.has(sku)) bySku.set(sku, []);
    bySku.get(sku)!.push(car);
    const n = norm(car.name);
    let entry = names.get(n);
    if (!entry) {
      const compact = n.replaceAll(" ", "");
      entry = {
        n,
        compact,
        parts: n.split(" ").filter((t) => t.length >= 2),
        cars: [],
      };
      names.set(n, entry);
      for (let j = 2; j < compact.length; j++) {
        const key = compact.slice(j - 2, j + 1);
        if (!grams.has(key)) grams.set(key, new Set());
        grams.get(key)!.add(entry);
      }
    }
    entry.cars.push(car);
  }
  return { bySku, grams };
}
function closeWord(a: string, b: string) {
  if (
    a.length < 5 ||
    b.length < 5 ||
    /[0-9]/.test(a + b) ||
    Math.abs(a.length - b.length) > 1
  )
    return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return (
    a.slice(i + Number(a.length >= b.length)) ===
    b.slice(i + Number(b.length >= a.length))
  );
}
const generic =
  /^(nissan|toyota|ferrari|porsche|mazda|lamborghini|mustang series|chevrolet|mercedes|mclaren|volkswagen|honda|premium|racing|edition|collection|motors|skyline series|custom|special|super|model|factory|orange|yellow|silver|black|white|original|limited|assorted)$/;
export function recognize(text: string, db: Car[]) {
  const lines = text
    .split(/\n/)
    .map((x) =>
      tokens(x)
        .join(" ")
        .replace(
          /\b(hot|wheels|mattel|china|malaysia|made|series|copyright|inc|www|assortment|com)\b/g,
          "",
        )
        .replace(/\b([a-z]{3}) (\d{2})\b/g, "$1$2")
        .trim(),
    )
    .filter(Boolean);
  const words = lines.join(" ").split(/\s+/),
    sku = new Set(words.filter((t) => /^[a-z]{1,3}\d{2,4}$/.test(t)));
  // Typical OCR errors in the last two numeric positions of a Mattel code.
  for (const w of words)
    if (/^[a-z]{3}o0[0-9]$/.test(w)) sku.add(w.slice(0, 3) + w.slice(-2));
  for (const w of words)
    if (/^[a-z]{3}[oilsbz0-9]{2}$/.test(w)) {
      const digits: Record<string, string> = {
        s: "5",
        b: "8",
        o: "0",
        i: "1",
        l: "1",
        z: "2",
      };
      sku.add(
        w.slice(0, 3) + Array.from(w.slice(3), (x) => digits[x] || x).join(""),
      );
    }
  let index = indexes.get(db);
  if (!index) {
    index = buildIndex(db);
    indexes.set(db, index);
  }
  const groups: Car[][] = [];
  for (const key of sku) {
    const found = index.bySku.get(key);
    if (found) groups.push(found);
  }
  const codes = groups.flat();
  const seen = new Set(codes.map((c) => norm(c.name)));
  for (const line of lines) {
    const clean = line.replace(/\s+/g, " ").slice(0, 160);
    const compact = clean.replaceAll(" ", "");
    if (
      compact.length < 4 ||
      generic.test(clean) ||
      !/[a-z]{2}/.test(compact) ||
      /^[a-z]{3}\d$/.test(clean) ||
      codes.some((c) => norm(c.name).includes(clean))
    )
      continue;
    const words = clean.split(" ").filter((t) => t.length >= 2);
    const nearby = new Set<Entry>();
    for (let i = 2; i < compact.length; i++) {
      const set = index.grams.get(compact.slice(i - 2, i + 1));
      if (set) for (const e of set) nearby.add(e);
    }
    const results: { e: Entry; score: number }[] = [];
    for (const e of nearby) {
      const { parts, n } = e;
      if (generic.test(n)) continue;
      const exact =
        compact === e.compact ||
        (n.length >= 5 && (" " + clean + " ").includes(" " + n + " "));
      const common = parts.filter((t) => words.includes(t)).length;
      const fragment =
        e.compact.includes(compact) &&
        compact.length >= 6 &&
        (common > 0 || words.every((t) => t.length >= 3));
      let score = exact
        ? 2 + n.length / 100
        : fragment
          ? 1.4 + (compact.length / e.compact.length) * 0.1
          : 0;
      if (!score) {
        const matched = parts.filter((p) =>
          words.some((w) => w === p || closeWord(w, p)),
        );
        const useful = matched.some((t) => t.length >= 5 && !generic.test(t));
        const strong = matched.some(
          (t) => t.length >= 6 && words.includes(t) && !generic.test(t),
        );
        const prefix = parts.some(
          (t) =>
            t.length >= 5 &&
            words.some(
              (w) =>
                w.length >= 3 && t.startsWith(w) && w !== t && !generic.test(t),
            ),
        );
        if (
          (matched.length >= 2 && (common >= 2 || useful)) ||
          strong ||
          (prefix && common > 0 && compact.length >= 7)
        ) {
          score =
            0.65 +
            ((matched.length + common * 0.4) / Math.max(parts.length, 3)) *
              0.48;
        }
      }
      // Listings often abbreviate Nissan's BNR34 or BCNR33 to GT-R34 / R33.
      if (score && n.includes("skyline")) {
        const gen = clean.match(/\b(?:bcnr|bnr|gt?r?|gu?r?|r)(3[234])\b/)?.[1];
        if (gen && /r3[234]/.test(n) && !n.includes("r" + gen)) continue;
        if (gen && n.includes("r" + gen)) score += 0.75;
      }
      if (score) results.push({ e, score });
    }
    results.sort((a, b) => b.score - a.score);
    if (results.length && !seen.has(results[0].e.n)) {
      const matches = results.filter((r) => r.score >= results[0].score - 0.1);
      const items = matches.flatMap((r) => r.e.cars);
      const partialCode = words.find((w) => /^[a-z]{3}\d$/.test(w));
      const refined = partialCode
        ? items.filter((c) => c.sku.toLowerCase().startsWith(partialCode))
        : [];
      groups.push(refined.length ? refined : items);
      seen.add(results[0].e.n);
    }
    if (groups.length >= 10) break;
  }
  return groups.slice(0, 10);
}
export function signature(frame: CanvasImageSource) {
  const small = document.createElement("canvas");
  small.width = 24;
  small.height = 16;
  const ctx = small.getContext("2d")!;
  ctx.drawImage(frame, 0, 0, 24, 16);
  const bytes = ctx.getImageData(0, 0, 24, 16).data;
  return Array.from(bytes).filter((_, i) => i % 4 !== 3);
}
export const distance = (a: number[], b: number[]) =>
  a.reduce((d, x, i) => d + Math.abs(x - b[i]), 0) / a.length;
