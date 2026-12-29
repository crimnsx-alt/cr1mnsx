import type { Car } from "./domain.ts";
export type Photo = [string, string, number, ("hwc" | "st")?];
export function photoUrl([image, , , site]: Photo) {
  if (site === "hwc")
    return (
      "https://www.hwcgarage.com/_img/rs:fit:1280:1280/el:1/q:80/plain/s3://media-hwc/public/" +
      image
    );
  if (site === "st")
    return "https://www.southtexasdiecast.com/hwguide/images/" + image + ".jpg";
  return "https://hotwheelsdb.com/images/" + image + ".webp";
}
export function photoCredit([, slug, , site]: Photo) {
  if (site === "hwc")
    return {
      title: "HWC Garage",
      url: "https://www.hwcgarage.com/en/vehicle/" + slug,
    };
  if (site === "st")
    return {
      title: "South Texas Diecast",
      url: "https://www.southtexasdiecast.com/hwguide/" + slug + ".html",
    };
  return {
    title: "HotWheelsDB",
    url: "https://hotwheelsdb.com/vehicles/" + slug,
  };
}
export type PhotoIndex = Record<string, Photo>;
export type Data = {
  fx: { date: string; rate: number };
  sources: Record<string, string>;
  dates: Record<string, string>;
  observed: Record<string, string>;
  quotes: Record<string, [number, string, number]>;
};
export type Estimate = {
  amount: number;
  grade: number;
  source: string;
  checked: string;
  updated: string;
  sku: string;
  year: number;
  sample: number;
  flag: boolean;
};
export function asRub(cents: number, rate: number) {
  return Math.round(cents * rate);
}
export function estimateIndex(cars: Car[], data: Data) {
  const out = new Map<string, Estimate>();
  const buckets = new Map<string, Car[]>();
  const byGroup = (c: Car) => {
    const era =
      c.kind === "STH" && c.year <= 2012
        ? "sth-early"
        : c.year < 1970
          ? "early"
          : c.year < 1990
            ? "classic"
            : c.year < 2010
              ? "old"
              : "modern";
    const k = c.kind + "-" + era + "-";
    const n = c.name
      .toLowerCase()
      .replace(/\s*\(\d+\w+ color.*?\)/gi, "")
      .trim();
    const series = c.series.split("·")[0].replace(/\d{4}/g, "").trim();
    return [
      k + "model:" + n + ":" + c.year,
      k + "model:" + n,
      k + "series:" + series + ":" + c.year,
      k + "series:" + series,
      k + "year:" + c.year,
      k + "family",
    ];
  };
  function from(
    source: Car,
    cents: number,
    grade: number,
    sample = 1,
  ): Estimate {
    const id = data.quotes[source.id][1];
    return {
      amount: asRub(cents, data.fx.rate),
      grade,
      source: data.sources[id],
      checked: data.dates[id],
      updated: data.observed[id],
      sku: source.sku,
      year: source.year,
      sample,
      flag: source.kind === "Mainline" && source.year >= 2010 && cents > 2500,
    };
  }
  for (const c of cars) {
    const r = data.quotes[c.id];
    if (!r) continue;
    const estimate = from(c, r[0], r[2]);
    out.set(c.id, estimate);
    if (estimate.flag) continue;
    for (const key of byGroup(c)) {
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(c);
    }
  }
  const medians = new Map<string, Estimate>();
  for (const c of cars) {
    if (out.has(c.id)) continue;
    const keys = byGroup(c);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i],
        list = buckets.get(key);
      if (!list || list.length < (i < 2 ? 1 : 5)) continue;
      if (!medians.has(key)) {
        const values = list
            .map((x) => data.quotes[x.id][0])
            .sort((a, b) => a - b),
          mid = values.length >> 1;
        const cents = Math.round(
          (values[mid] + values[(values.length - 1) >> 1]) / 2,
        );
        const example = list.reduce((a, b) =>
          Math.abs(data.quotes[a.id][0] - cents) <
          Math.abs(data.quotes[b.id][0] - cents)
            ? a
            : b,
        );
        const t = from(example, cents, i < 2 ? 3 : i < 4 ? 4 : 5, list.length);
        if (t.grade >= 4)
          t.source = "https://www.hallsguide.com/price-guide-index/";
        medians.set(key, t);
      }
      out.set(c.id, medians.get(key)!);
      break;
    }
  }
  return out;
}
export const gradeLabel = [
  "По артикулу",
  "Справочник",
  "По модели",
  "Похожий выпуск",
  "По серии",
  "Категория",
];
export const usable = (e?: Estimate) =>
  e && e.grade < 3 && !e.flag ? e.amount : 0;
export const rounded = (n: number) =>
  Math.round(n / 100).toLocaleString("ru-RU") + " ₽";
