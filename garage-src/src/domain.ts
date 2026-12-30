export type Car = {
  id: string;
  name: string;
  sku: string;
  year: number;
  series: string;
  kind: string;
  color: string;
  img: string;
  no: string;
  hay: string;
};
export type Item = {
  id: string;
  car: string;
  qty: number;
  buy: number;
  target: number;
  condition: string;
  date: string;
  pic?: string;
  sold?: number;
  soldAt?: string;
  expenses?: number;
  rate?: number;
};
export type Quote = {
  id: string;
  car: string;
  source: string;
  url: string;
  price: number;
  date: string;
  city: string;
  condition: string;
  store?: boolean;
  available?: boolean;
};
export type State = {
  items: Item[];
  quotes: Quote[];
  likes: string[];
  recent: string[];
  custom: Car[];
  codes: Record<string, string[]>;
  settings: {
    theme: string;
    city: string;
    rate: number;
    cost: number;
    goal: number;
  };
};
export const initial = (): State => ({
  items: [],
  quotes: [],
  likes: [],
  recent: [],
  custom: [],
  codes: {},
  settings: { theme: "light", city: "", rate: 0, cost: 0, goal: 30 },
});
export const featured =
  "HYW59 HYY04 JBB86 JBB35 HYY72 JBB48 JBB93 HYY93 HYW34 HYY30 HYX17 JBB92".split(
    " ",
  );
export const dateNow = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
export const uid = () => crypto.randomUUID();
export const rub = (n: number) =>
  Number.isFinite(n)
    ? (n / 100).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " ₽"
    : "—";
export const cash = (v: string | number) =>
  Math.round(Number(String(v).replace(",", ".")) * 100);
export const colorNames: Record<string, string> = {
  red: "красный",
  blue: "синий голубой",
  black: "чёрный",
  white: "белый",
  pink: "розовый",
  yellow: "жёлтый",
  rosso: "красный",
  giallo: "жёлтый",
  green: "зелёный",
  gold: "золотой",
  silver: "серебристый",
  orange: "оранжевый",
  purple: "фиолетовый",
  gray: "серый",
  grey: "серый",
  brown: "коричневый",
  magenta: "пурпурный",
};
export const colorRu = (c: string) =>
  Object.keys(colorNames).find((v) =>
    new RegExp("\\b" + v + "\\b", "i").test(c),
  ) || "";
const alias: Record<string, string> = {
  ниссан: "nissan",
  нисан: "nissan",
  скаилаин: "skyline",
  скаи: "sky",
  порш: "porsche",
  порше: "porsche",
  феррари: "ferrari",
  ферари: "ferrari",
  бмв: "bmw",
  мерседес: "mercedes",
  мазда: "mazda",
  форд: "ford",
  мустанг: "mustang",
  тойота: "toyota",
  тойотаа: "toyota",
  тойта: "toyota",
  тойотаcупра: "supra",
  супра: "supra",
  хонда: "honda",
  ламборгини: "lamborghini",
  ламборджини: "lamborghini",
  ламба: "lamborghini",
  ауди: "audi",
  фольксваген: "volkswagen",
  шевроле: "chevrolet",
  додж: "dodge",
  корвет: "corvette",
  бугатти: "bugatti",
  макларен: "mclaren",
  камаро: "camaro",
  премиум: "premium",
  датсун: "datsun",
  ягуар: "jaguar",
  мицубиси: "mitsubishi",
  субару: "subaru",
  хот: "",
  вилс: "",
  вилз: "",
  хотвилс: "",
  hotwheels: "",
};
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/g, " ")
    .trim();
export const tokens = (s: string) =>
  norm(s.replace(/hot wheels/gi, ""))
    .split(" ")
    .map((v) => alias[v] ?? v)
    .filter(Boolean);
export function makeCar([id, name, sku, year, series, kind, color, img, no]: [
  string,
  string,
  string,
  number,
  string,
  string,
  string,
  string,
  string,
]): Car {
  series = series
    .replace(/New for \d+!/gi, "")
    .replace(
      /(\S)(Super Treasure Hunt|Treasure Hunt|Kroger Exclusive|Target Red Edition|Walmart Exclusive)/g,
      "$1 · $2",
    )
    .trim();
  name = name.replace(/\s*\(\d+(st|nd|rd|th) Color\)/gi, "");
  const hay = norm(
    [
      name,
      sku,
      year,
      series,
      kind,
      color,
      no,
      colorNames[colorRu(color)],
      kind === "TH"
        ? "Treasure Hunt"
        : kind === "STH"
          ? "Super Treasure Hunt"
          : "",
      name.replace(/[-\s]/g, ""),
      name.replace(/b(?:cn|n)r/gi, "R"),
    ].join(" "),
  );
  return { id, name, sku, year, series, kind, color, img, no, hay };
}
export function profit(
  buy: number,
  sale: number,
  rate: number,
  cost: number,
  goal: number,
) {
  const fee = Math.round((sale * rate) / 100),
    net = sale - fee - buy - cost,
    total = buy + cost;
  return {
    net,
    fee,
    roi: total ? (net / total) * 100 : 0,
    even: Math.ceil((total * 100) / (100 - rate)),
    target: Math.ceil((total * (100 + goal)) / (100 - rate)),
    max: Math.floor(((sale - fee) * 100) / (100 + goal)) - cost,
  };
}
export function latest(list: Quote[]) {
  const seen = new Set<string>();
  return list
    .slice()
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((q) => {
      let key = q.url?.split(/[?#]/)[0].replace(/\/$/, "") || q.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
export function market(
  quotes: Quote[],
  car: string,
  condition: string,
  city: string,
  today = dateNow(),
) {
  const all = latest(
    quotes.filter(
      (q) =>
        q.car === car &&
        q.condition === condition &&
        !q.store &&
        q.price > 0 &&
        (!city || norm(q.city) === norm(city)),
    ),
  );
  const fresh = all.filter(
    (q) =>
      Date.parse(today) - Date.parse(q.date) <= 30 * 86400000 &&
      q.date <= today,
  );
  const current = fresh.length ? fresh : all,
    prices = current.map((q) => q.price).sort((a, b) => a - b),
    mid = prices.length >> 1;
  const median = prices.length
    ? Math.round((prices[mid] + prices[(prices.length - 1) >> 1]) / 2)
    : 0;
  return {
    all,
    current,
    median,
    min: prices[0],
    max: prices.at(-1) ?? 0,
    stale: !fresh.length && !!prices.length,
    reliable: fresh.length >= 3 && prices.at(-1)! <= prices[0] * 2,
  };
}
export function safeUrl(s: string) {
  try {
    let u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch {
    return "";
  }
}
export function validQuote(q: Quote) {
  return (
    !!q &&
    typeof q.id === "string" &&
    typeof q.car === "string" &&
    typeof q.source === "string" &&
    typeof q.city === "string" &&
    typeof q.url === "string" &&
    (!q.url || !!safeUrl(q.url)) &&
    Number.isSafeInteger(q.price) &&
    q.price > 0 &&
    typeof q.date === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(q.date) &&
    Number.isFinite(Date.parse(q.date)) &&
    q.date <= dateNow() &&
    ["В упаковке", "Без упаковки", "Повреждена"].includes(q.condition)
  );
}
export function validState(x: State) {
  return (
    !!x &&
    [x.items, x.quotes, x.likes, x.recent, x.custom].every(Array.isArray) &&
    x.quotes.every(validQuote) &&
    x.items.every(
      (i) =>
        i &&
        typeof i.car === "string" &&
        typeof i.id === "string" &&
        Number.isSafeInteger(i.qty) &&
        i.qty > 0 &&
        Number.isSafeInteger(i.buy) &&
        i.buy >= 0 &&
        Number.isSafeInteger(i.target) &&
        i.target >= 0 &&
        typeof i.condition === "string" &&
        typeof i.date === "string" &&
        (i.sold == null ||
          (Number.isSafeInteger(i.sold) &&
            i.sold > 0 &&
            Number.isFinite(i.rate) &&
            Number.isSafeInteger(i.expenses) &&
            typeof i.soldAt === "string")) &&
        (!i.pic || /^data:image\/jpeg;base64,/.test(i.pic)),
    ) &&
    x.custom.every(
      (c) =>
        c &&
        [c.id, c.sku, c.name, c.series, c.hay, c.color].every(
          (s) => typeof s === "string",
        ) &&
        !c.img,
    ) &&
    [...x.likes, ...x.recent].every((id) => typeof id === "string") &&
    !!x.settings &&
    typeof x.settings.city === "string" &&
    [x.settings.rate, x.settings.goal, x.settings.cost].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) &&
    x.settings.rate < 100 &&
    x.codes &&
    Object.values(x.codes).every(Array.isArray)
  );
}
