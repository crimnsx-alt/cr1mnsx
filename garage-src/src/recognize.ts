import { norm, type Car } from "./domain.ts";
export function recognize(text: string, db: Car[]) {
  const lines = text
    .split(/\n/)
    .map((x) =>
      norm(x)
        .replace(
          /\b(hot|wheels|mattel|china|malaysia|made|series|copyright|inc|www|assortment|com)\b/g,
          "",
        )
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
  const codes = db.filter((c) => sku.has(c.sku.toLowerCase()));
  const groups: Car[][] = [];
  for (const key of new Set(codes.map((c) => c.sku)))
    groups.push(codes.filter((c) => c.sku === key));
  const seen = new Set(codes.map((c) => norm(c.name)));
  for (const line of lines) {
    const clean = line.replace(/\s+/g, " "),
      query = new Set(clean.split(" ").filter((t) => t.length >= 2));
    if (
      clean.length < 4 ||
      !query.size ||
      codes.some((c) => norm(c.name).includes(clean))
    )
      continue;
    const scores = new Map<string, number>(),
      results: { c: Car; n: string; score: number }[] = [];
    for (const c of db) {
      const n = norm(c.name);
      let score = scores.get(n);
      if (score === undefined) {
        const parts = n.split(" ").filter((t) => t.length >= 2);
        const common = parts.filter((t) => query.has(t)).length;
        const exact =
          (clean.includes(n) && n.length >= 5) ||
          n.replace(/ /g, "") === clean.replace(/ /g, "");
        // The beginning/end of a name may be outside the camera frame.
        // Match a substantial contiguous fragment, preserving all close variants.
        // Partial product codes are intentionally not completed or guessed.
        const fragment =
          n.includes(clean) &&
          clean.replace(/ /g, "").length >= 6 &&
          (common > 0 ||
            (clean.includes(" ") &&
              clean.split(" ").every((t) => t.length >= 3)));
        score = exact
          ? 2 + n.length / 100
          : fragment
            ? 1.2 + (0.1 * clean.length) / n.length
            : common >= 2 ||
                (common === 1 && clean.length >= 6 && n.includes(clean))
              ? (common * 2) / (parts.length + query.size)
              : 0;
        scores.set(n, score);
      }
      if (score >= 0.42) results.push({ c, n, score });
    }
    results.sort((a, b) => b.score - a.score);
    if (results.length && !seen.has(results[0].n)) {
      seen.add(results[0].n);
      groups.push(
        results
          .filter((r) => r.score >= results[0].score - 0.15)
          .map((r) => r.c),
      );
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
