import { render, type ComponentChildren } from "preact";
import { useEffect, useRef, useState, useMemo } from "preact/hooks";
import {
  House,
  LayoutGrid,
  ScanLine,
  Warehouse,
  Calculator,
  Settings,
  Search,
  SlidersHorizontal,
  Heart,
  ArrowRight,
  Plus,
  ChevronRight,
  ChevronLeft,
  ExternalLink,
  Store,
  Check,
  X,
  Camera,
  CarFront,
  RefreshCw,
  Download,
  Upload,
  Trash2,
  Pencil,
  History,
  WifiOff,
  ChevronsUpDown,
  ArrowUpRight,
  MapPin,
  Image as ImageIcon,
  Bookmark,
  Package,
  ChartNoAxesCombined,
  Cloud,
  Sun,
  Moon,
  Info,
  ChevronDown,
  RotateCcw,
} from "lucide-preact";
import {
  state as s,
  save,
  init,
  find,
  all,
  prices,
  toast,
  notice,
  online,
  feed,
  checked,
  api,
  status,
  conflict,
  sync,
  refresh,
  cars,
} from "./store";
import {
  profit,
  rub,
  cash,
  market,
  latest,
  uid,
  tokens,
  norm,
  featured,
  safeUrl,
  dateNow,
  validState,
  validQuote,
  makeCar,
  colorNames,
  colorRu,
  type Car,
  type Item,
  type Quote,
  type State,
} from "./domain";
import { Scanner, ocr, fromFile } from "./scanner";
import { guide, estimates, images } from "./store";
import { gradeLabel, rounded, usable, photoUrl, photoCredit } from "./guide";
const root = document.getElementById("app")!;
const tabs = [
  ["home", "Главная", House],
  ["catalog", "Каталог", LayoutGrid],
  ["scan", "Сканер", ScanLine],
  ["garage", "Мой гараж", Warehouse],
  ["calc", "Расчёт", Calculator],
] as const;
const conditions = ["В упаковке", "Без упаковки", "Повреждена"];
const groups = ["Все", "Mainline", "Premium", "TH", "STH", "Мои модели"];
const count = (n: number) => n.toLocaleString("ru-RU");
const date = (v: string) =>
  v
    ? new Date(v.length === 10 ? v + "T12:00" : v).toLocaleDateString("ru-RU")
    : "—";
const go = (path: string) => {
  location.hash = path;
};
const fields = (e: SubmitEvent) =>
  Object.fromEntries(
    new FormData(e.currentTarget as HTMLFormElement),
  ) as Record<string, string>;
const qstr = (c: Car) =>
  encodeURIComponent("Hot Wheels " + c.name + " " + c.sku);
const shop = (c: Car) => "https://market.yandex.ru/search?text=" + qstr(c);
const avito = (c: Car) => "https://www.avito.ru/rossiya?q=" + qstr(c);
const lookup = (id: string) => find(id)!;
const mkt = (c: Car, condition = conditions[0]) =>
  market(prices(), c.id, condition, s.settings.city);
const inGarage = (id?: string) =>
  s.items
    .filter((x) => !x.sold && (!id || x.car === id))
    .reduce((a, i) => a + i.qty, 0);
const stars = (c: Car) => s.likes.includes(c.id);
function like(c: Car) {
  save(
    {
      likes: stars(c) ? s.likes.filter((x) => x !== c.id) : [c.id, ...s.likes],
    },
    stars(c) ? "Убрано из избранного" : "В избранном",
  );
}
function view(c: Car) {
  save({ recent: [c.id, ...s.recent.filter((x) => x !== c.id)].slice(0, 40) });
  go("car/" + encodeURIComponent(c.id));
}
function back() {
  if (history.state?.hw) history.back();
  else go("home");
}
function Link({
  href,
  children,
}: {
  href: string;
  children: ComponentChildren;
}) {
  return (
    <a target="_blank" rel="noopener noreferrer" href={href}>
      {children}
      <ArrowUpRight size={16} />
    </a>
  );
}
function Empty({
  icon: Icon = CarFront,
  title,
  children,
}: {
  icon?: typeof CarFront;
  title: string;
  children?: ComponentChildren;
}) {
  return (
    <div class="empty">
      <Icon size={34} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
function Head({ title, extra }: { title: string; extra?: ComponentChildren }) {
  return (
    <div class="row heading">
      <button class="icon" aria-label="Назад" onClick={back}>
        <ChevronLeft />
      </button>
      <h1>{title}</h1>
      {extra}
    </div>
  );
}
function Title({
  children,
  action,
  click,
}: {
  children: ComponentChildren;
  action?: string;
  click?: () => void;
}) {
  return (
    <div class="row section">
      <h2>{children}</h2>
      {action && (
        <button class="text" onClick={click}>
          {action}
          <ChevronRight size={17} />
        </button>
      )}
    </div>
  );
}
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      d.close();
      document.body.style.overflow = "";
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div class="panel">
        <div class="row">
          <h2>{title}</h2>
          <button class="icon" onClick={close} aria-label="Закрыть">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Field({
  label,
  name,
  val,
  min = 0,
  max = 9999999,
  required = true,
  on,
  step = "0.01",
}: {
  label: string;
  name: string;
  val?: number | string;
  min?: number;
  max?: number;
  required?: boolean;
  on?: (v: string) => void;
  step?: string;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        step={step}
        inputMode={step === "1" ? "numeric" : "decimal"}
        min={min}
        max={max}
        name={name}
        placeholder="0"
        required={required}
        value={val}
        onInput={(e) => on?.(e.currentTarget.value)}
      />
    </label>
  );
}
function Select({
  label,
  name,
  val,
  opts,
  on,
}: {
  label: string;
  name: string;
  val?: string;
  opts: string[];
  on?: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <select
        name={name}
        value={val}
        onChange={(e) => on?.(e.currentTarget.value)}
      >
        {opts.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function Picture({
  c,
  pic,
  actual = false,
}: {
  c: Car;
  pic?: string;
  actual?: boolean;
}) {
  const n = c.year === 2025 ? featured.indexOf(c.sku) : -1;
  const [attempt, fail] = useState(0);
  const user = pic || s.items.find((i) => i.car === c.id && i.pic)?.pic;
  const data = images[c.id];
  const extra: Record<string, string> = {
    "2026-JJK02-Mainline":
      "https://www.hallsguide.com/wp-content/uploads/2026/03/154.jpg",
    "2026-JJH49-Mainline":
      "https://www.hallsguide.com/wp-content/uploads/2026/03/163.jpg",
    "2026-JJL84-Mainline":
      "https://wheelcollectors.com/cdn/shop/files/20261103_095154_540x.jpg?v=1793727653",
    "2025-JBB86-Mainline":
      "https://wheelcollectors.com/cdn/shop/files/20261210_142000_540x.jpg?v=1797016243",
  };
  const links = [
    { url: user, caption: "" },
    {
      url: data && photoUrl(data),
      caption:
        data?.[2] === 2 ? "Другой год" : data?.[2] === 1 ? "Пример модели" : "",
    },
    { url: extra[c.id], caption: "" },
    {
      url:
        c.img &&
        "https://static.wikia.nocookie.net/hotwheels/images/" +
          c.img +
          "/revision/latest/scale-to-width-down/480",
      caption: "",
    },
  ].filter((p) => p.url);
  const next = links[attempt];
  if (next)
    return (
      <>
        <img
          key={next.url}
          loading={actual ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          src={next.url}
          alt={c.name}
          onError={() => fail((a) => a + 1)}
        />
        {next.caption && <small class="photo-caption">{next.caption}</small>}
      </>
    );
  if (n >= 0)
    return (
      <>
        <div
          role="img"
          aria-label={"Иллюстрация " + c.name}
          class="sprite"
          style={{
            backgroundPosition:
              (n % 3) * 50 + "% " + (Math.floor(n / 3) * 100) / 3 + "%",
          }}
        />
        <small class="photo-caption">Иллюстрация</small>
      </>
    );
  return <Profile c={c} />;
}
function Star({ c }: { c: Car }) {
  return (
    <button
      class={"star icon " + (stars(c) ? "on" : "")}
      aria-label={stars(c) ? "Из избранного" : "В избранное"}
      aria-pressed={stars(c)}
      onClick={() => like(c)}
    >
      <Heart size={20} fill={stars(c) ? "currentColor" : "none"} />
    </button>
  );
}
function Card({ c, condition }: { c: Car; condition?: string }) {
  const e =
    !condition || condition === conditions[0] ? estimates.get(c.id) : undefined;
  const m = mkt(c, condition),
    qty = inGarage(c.id);
  return (
    <article class="card">
      <button class="card-main" onClick={() => view(c)}>
        <div class="row">
          <span class={"tag " + c.kind}>{c.kind}</span>
          {qty > 0 && <small>В гараже · {qty}</small>}
        </div>
        <div class="photo">
          <Picture c={c} />
        </div>
        <strong>{c.name}</strong>
        <small>
          {c.year} · {c.sku}
          {c.no ? " · №" + c.no : ""}
        </small>
        <div class="row card-foot">
          {m.median && !m.stale ? (
            <div>
              <b>{rub(m.median)}</b>
              <small>Объявления РФ</small>
            </div>
          ) : e ? (
            <div>
              <b>
                {e.grade >= 2 ? "≈ " : ""}
                {rounded(e.amount)}
              </b>
              <small>
                {e.flag ? "Проверить цену" : "США · " + gradeLabel[e.grade]}
              </small>
            </div>
          ) : (
            <span>{m.stale ? "Архив цен" : "Проверить цену"}</span>
          )}
          <ArrowRight size={16} />
        </div>
      </button>
      <Star c={c} />
    </article>
  );
}
function Grid({ list, condition }: { list: Car[]; condition?: string }) {
  return (
    <div class="grid">
      {list.map((c) => (
        <Card key={c.id} c={c} condition={condition} />
      ))}
    </div>
  );
}
function SearchBox({
  value,
  change,
  filter,
}: {
  value: string;
  change: (v: string) => void;
  filter?: () => void;
}) {
  return (
    <div class="search">
      <Search size={21} />
      <input
        aria-label="Поиск"
        type="search"
        enterKeyHint="search"
        value={value}
        onInput={(e) => change(e.currentTarget.value)}
        placeholder="Модель, серия или артикул"
      />
      {filter && (
        <button aria-label="Фильтры" onClick={filter}>
          <SlidersHorizontal size={20} />
        </button>
      )}
    </div>
  );
}
const filters = {
  kind: "Все",
  year: "",
  color: "",
  series: "",
  min: "",
  max: "",
  mode: "Все выпуски",
  condition: conditions[0],
};
let search = "",
  filter = { ...filters },
  limit = 24,
  scrollY = 0;
function prioritize(rows: Car[]) {
  const chosen = rows.filter(
    (c) => c.year === 2025 && featured.includes(c.sku),
  );
  const preferred = new Set(chosen);
  return [
    ...chosen.sort((a, b) => featured.indexOf(a.sku) - featured.indexOf(b.sku)),
    ...rows.filter((x) => !preferred.has(x)),
  ];
}
function matches(q: string) {
  const t = tokens(q);
  return prioritize(
    all().filter((c) => t.every((word) => c.hay.includes(word))),
  );
}
function Catalog({ likes = false }: { likes?: boolean }) {
  const [query, setQ] = useState(likes ? "" : search),
    [f, setF] = useState(likes ? filters : filter),
    [modal, open] = useState(false),
    [num, more] = useState(likes ? 24 : limit);
  const reset = (q: string, z: typeof filters) => {
    setF(z);
    setQ(q);
    more(24);
    if (!likes) {
      filter = z;
      search = q;
      limit = 24;
    }
  };
  const results = useMemo(() => {
    const rows = matches(query).filter(
      (c) =>
        (!likes || stars(c)) &&
        (f.mode !== "По артикулу" || estimates.get(c.id)?.grade === 0) &&
        (f.mode !== "С фото выпуска" || images[c.id]?.[2] === 0) &&
        (f.kind === "Все" || f.kind === c.kind) &&
        (!f.year || c.year === +f.year) &&
        (!f.color || colorRu(c.color) === f.color) &&
        (!f.series || c.hay.includes(norm(f.series))) &&
        (f.mode !== "В гараже" || inGarage(c.id)) &&
        (f.mode !== "Избранное" || stars(c)),
    );
    if (f.min || f.max || f.mode === "С ценой" || f.mode === "Выгодные")
      return rows.filter((c) => {
        const m = mkt(c, f.condition);
        const g =
          f.condition === conditions[0] ? estimates.get(c.id) : undefined;
        const amount = m.median && !m.stale ? m.median : usable(g);
        if (
          !amount ||
          (f.min && amount < cash(f.min)) ||
          (f.max && amount > cash(f.max))
        )
          return false;
        if (f.mode === "Выгодные")
          return (
            m.reliable &&
            storesFor(c.id, f.condition).some(
              (q) =>
                q.available &&
                profit(
                  q.price,
                  m.median,
                  s.settings.rate,
                  s.settings.cost,
                  s.settings.goal,
                ).roi >= s.settings.goal,
            )
          );
        return true;
      });
    return rows;
  }, [query, f, s, feed, guide]);
  useEffect(() => {
    if (!likes && scrollY) window.scrollTo(0, scrollY);
  }, []);
  return (
    <>
      <Head
        title={likes ? "Избранное" : "Каталог"}
        extra={
          <button
            aria-label="Своя модель"
            class="icon"
            onClick={() => go("new")}
          >
            <Plus />
          </button>
        }
      />
      <SearchBox
        value={query}
        change={(v) => reset(v, f)}
        filter={() => open(true)}
      />
      <div class="chips">
        {groups.map((g) => (
          <button
            class={g === f.kind ? "selected" : ""}
            onClick={() => reset(query, { ...f, kind: g })}
          >
            {g}
          </button>
        ))}
      </div>
      <div class="row meta">
        <small>Найдено · {count(results.length)}</small>
        {(query || JSON.stringify(f) !== JSON.stringify(filters)) && (
          <button class="text" onClick={() => reset("", filters)}>
            Сбросить
          </button>
        )}
      </div>
      <Grid list={results.slice(0, num)} condition={f.condition} />
      {num < results.length && (
        <button
          class="soft wide"
          onClick={() => {
            more(num + 36);
            if (!likes) limit = num + 36;
          }}
        >
          Показать ещё <ChevronDown size={18} />
        </button>
      )}
      {!results.length && (
        <Empty
          title={likes ? "Пока нет совпадений" : "Нет подходящих выпусков"}
          icon={likes ? Heart : Search}
        >
          <p>
            {likes
              ? "Нажмите на сердце в каталоге, чтобы сохранить модель."
              : "Попробуйте артикул с оборота упаковки или добавьте свой выпуск."}
          </p>
          <button class="soft" onClick={() => go(likes ? "catalog" : "new")}>
            {likes ? "В каталог" : "Своя модель"}
          </button>
        </Empty>
      )}
      {modal && (
        <Dialog title="Фильтры" close={() => open(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              reset(query, { ...f, ...(fields(e) as Partial<typeof f>) });
              open(false);
            }}
          >
            <Select
              label="Показать"
              name="mode"
              val={f.mode}
              opts={[
                "Все выпуски",
                "В гараже",
                "Избранное",
                "С ценой",
                "По артикулу",
                "С фото выпуска",
                "Выгодные",
              ]}
            />
            <div class="pair">
              <Field
                name="year"
                val={f.year}
                label="Год выпуска"
                min={1968}
                max={2099}
                step="1"
                required={false}
              />
              <label>
                Цвет
                <select name="color" value={f.color}>
                  <option value="">Любой</option>
                  {Object.entries(colorNames).map(([v, n]) => (
                    <option value={v}>
                      {n} · {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Серия
              <input
                name="series"
                value={f.series}
                placeholder="Например, HW Drift"
              />
            </label>
            <Select
              name="condition"
              label="Состояние для оценки"
              val={f.condition}
              opts={conditions}
            />
            <div class="pair">
              <Field
                label="Цена от, ₽"
                name="min"
                val={f.min}
                required={false}
              />
              <Field label="До, ₽" name="max" val={f.max} required={false} />
            </div>
            <button class="primary">Применить</button>
          </form>
        </Dialog>
      )}
    </>
  );
}
function homeSearch(v: string) {
  search = v;
  filter = { ...filters };
  limit = 24;
  scrollY = 0;
  go("catalog");
}
function Home() {
  const picks = featured
    .map((x) => cars.find((c) => c.sku === x && c.year === 2025)!)
    .filter(Boolean);
  const recent = s.recent.map(find).filter(Boolean) as Car[];
  const [q, setQ] = useState("");
  const deals = latest(prices().filter((x) => x.store && x.available)).filter(
    (x) => {
      const c = find(x.car);
      if (!c) return false;
      const m = mkt(c, x.condition);
      return (
        m.reliable &&
        profit(
          x.price,
          m.median,
          s.settings.rate,
          s.settings.cost,
          s.settings.goal,
        ).roi >= s.settings.goal
      );
    },
  );
  return (
    <>
      <div class="row brand">
        <button aria-label="HW Garage" onClick={() => go("home")}>
          <span class="mark">
            <i />
            <i />
            <i />
          </span>
          HW<span>GARAGE</span>
        </button>
        <div class="row">
          <button
            class="icon"
            aria-label="Избранное"
            onClick={() => go("likes")}
          >
            <Heart size={22} />
          </button>
          <button
            class="icon"
            aria-label="Настройки"
            onClick={() => go("settings")}
          >
            <Settings size={22} />
          </button>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          homeSearch(q);
        }}
      >
        <SearchBox value={q} change={setQ} filter={() => homeSearch(q)} />
      </form>
      {q.trim() ? (
        <>
          <Title action="Все результаты" click={() => homeSearch(q)}>
            Поиск
          </Title>
          <Grid list={matches(q).slice(0, 8)} />
          {!matches(q).length && (
            <Empty title="Совпадений нет">
              <button class="soft" onClick={() => go("new")}>
                Добавить модель
              </button>
            </Empty>
          )}
        </>
      ) : (
        <>
          <section class="hero">
            <div>
              <div class="eyebrow">
                <i /> HOT WHEELS
              </div>
              <h1>
                Проверить
                <br />
                машинку
              </h1>
              <button onClick={() => go("scan")}>
                <ScanLine size={20} />
                Сканировать
              </button>
            </div>
          </section>
          <div class="shortcuts">
            {(
              [
                [Warehouse, "Мой гараж", count(inGarage()) + " шт.", "garage"],
                [
                  Store,
                  "Магазины",
                  latest(prices().filter((x) => x.store)).length + " цен",
                  "shops",
                ],
                [History, "История", recent.length + " просм.", "history"],
              ] as const
            ).map(([Icon, name, n, path]) => (
              <button onClick={() => go(path)}>
                <Icon />
                <span>
                  {name}
                  <small>{n}</small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
          {deals.length > 0 && (
            <>
              <Title>Подходят по доходности</Title>
              <div class="box">
                {deals.slice(0, 4).map((q) => (
                  <Offer q={q} />
                ))}
              </div>
            </>
          )}
          {recent.length > 0 && (
            <>
              <Title action="История" click={() => go("history")}>
                Недавно смотрели
              </Title>
              <div class="recent">
                {recent.slice(0, 4).map((c) => (
                  <Mini c={c} action={() => view(c)} />
                ))}
              </div>
            </>
          )}
          <Title action="В каталог" click={() => homeSearch("")}>
            Подборка моделей
          </Title>
          <Grid list={picks.slice(0, 8)} />
          <button class="soft wide" onClick={() => homeSearch("")}>
            Все выпуски · {count(all().length)} <ArrowRight size={17} />
          </button>
          <small class="note">
            Цены в рублях по Hall’s Guide. Значок ≈ означает ориентир по похожим
            выпускам или группе.
          </small>
          <button class="sync" onClick={() => refresh()}>
            <RefreshCw size={16} />
            {guide
              ? "Курс ЦБ от " + date(guide.fx.date) + " · Обновить"
              : "Проверить обновления цен"}
          </button>
        </>
      )}
    </>
  );
}
function Mini({
  c,
  action,
  pic,
  sub,
}: {
  c: Car;
  action: () => void;
  pic?: string;
  sub?: string;
}) {
  return (
    <button class="mini" onClick={action}>
      <div class="thumb">
        <Picture key={c.id} c={c} pic={pic} />
      </div>
      <span>
        {c.name}
        <small>
          {sub || [c.year, c.sku, c.color].filter(Boolean).join(" · ")}
        </small>
      </span>
      <ChevronRight size={18} />
    </button>
  );
}
function Picker({ on, close }: { on: (c: Car) => void; close: () => void }) {
  const [q, set] = useState("");
  const [n, more] = useState(15);
  let rows = q
    ? matches(q)
    : [...new Set([...s.recent.map(lookup), ...all()])].filter(Boolean);
  return (
    <Dialog title="Выберите выпуск" close={close}>
      <SearchBox
        value={q}
        change={(v) => {
          set(v);
          more(15);
        }}
      />
      {rows.slice(0, n).map((c) => (
        <Mini key={c.id} c={c} action={() => on(c)} />
      ))}
      {!rows.length && <p>Ничего не найдено</p>}
      {n < rows.length && (
        <button class="soft wide" onClick={() => more(n + 25)}>
          Ещё
        </button>
      )}
      <button class="text" onClick={() => go("new")}>
        Добавить свою модель
      </button>
    </Dialog>
  );
}
function storesFor(id: string, cond: string) {
  return latest(
    prices().filter(
      (x) =>
        x.car === id &&
        x.store &&
        x.condition === cond &&
        (!s.settings.city || norm(x.city) === norm(s.settings.city)),
    ),
  );
}
function Offer({ q, remove = false }: { q: Quote; remove?: boolean }) {
  const c = find(q.car);
  if (!c) return null;
  const m = mkt(c, q.condition),
    p = profit(
      q.price,
      m.median,
      s.settings.rate,
      s.settings.cost,
      s.settings.goal,
    );
  return (
    <div class="offer">
      <div class="row">
        <button class="name" onClick={() => view(c)}>
          {c.name}
        </button>
        <b>{rub(q.price)}</b>
      </div>
      <small>
        {q.source} · {q.city || "Россия"} · {date(q.date)} · {q.condition}
        {q.store ? (q.available ? " · В наличии" : " · Нет в наличии") : ""}
      </small>
      {q.store && (
        <small>
          {m.reliable
            ? "Прибыль по медиане " + rub(p.net)
            : "Недостаточно объявлений для сравнения"}
        </small>
      )}
      <div class="row">
        {q.url && <Link href={safeUrl(q.url)}>Источник</Link>}
        {q.store && (
          <button
            class="text"
            onClick={() =>
              go(
                "calc/" +
                  encodeURIComponent(c.id) +
                  "/" +
                  q.price +
                  "/" +
                  conditions.indexOf(q.condition),
              )
            }
          >
            Рассчитать
          </button>
        )}
        {remove && s.quotes.includes(q) && (
          <button
            aria-label="Удалить цену"
            class="icon"
            onClick={() => {
              if (confirm("Удалить эту запись?"))
                save({ quotes: s.quotes.filter((x) => x !== q) });
            }}
          >
            <Trash2 size={17} />
          </button>
        )}
      </div>
    </div>
  );
}
function QuoteForm({
  c,
  store,
  cond,
  close,
}: {
  c: Car;
  store: boolean;
  cond: string;
  close: () => void;
}) {
  return (
    <Dialog title={store ? "Цена магазина" : "Цена объявления"} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          let f = fields(e);
          const q = {
            id: uid(),
            car: c.id,
            source: f.source.trim(),
            price: cash(f.price),
            condition: f.cond,
            city: f.city.trim(),
            date: f.date,
            url: f.url.trim(),
            store,
            available: !!f.stock,
          };
          if (!validQuote(q) || !q.source)
            return alert(
              "Укажите источник, корректную цену и ссылку HTTPS либо оставьте ссылку пустой",
            );
          save({ quotes: [...s.quotes, q] }, "Цена сохранена");
          close();
        }}
      >
        <p>
          {c.name} · {c.sku}
        </p>
        <div class="pair">
          <Field label="За штуку, ₽" name="price" min={0.01} />
          <label>
            Дата проверки
            <input
              name="date"
              type="date"
              max={dateNow()}
              value={dateNow()}
              required
            />
          </label>
        </div>
        <Select name="cond" label="Состояние" opts={conditions} val={cond} />
        <label>
          {store ? "Магазин" : "Источник"}
          <input
            name="source"
            required
            maxLength={70}
            value={store ? "" : "Авито"}
          />
        </label>
        <label>
          Город
          <input name="city" value={s.settings.city} placeholder="Вся Россия" />
        </label>
        <label>
          Ссылка, если есть
          <input name="url" type="url" placeholder="https://…" />
        </label>
        {store && (
          <label class="inline">
            <input name="stock" type="checkbox" checked />В наличии
          </label>
        )}
        <button class="primary">Сохранить</button>
      </form>
    </Dialog>
  );
}

function Recommendation({
  buy,
  c,
  cond,
}: {
  buy: number;
  c: Car;
  cond: string;
}) {
  const m = mkt(c, cond),
    cfg = s.settings,
    p = profit(buy, m.median, cfg.rate, cfg.cost, cfg.goal);
  const amount = cond === conditions[0] ? usable(estimates.get(c.id)) : 0;
  if (!m.reliable && amount && buy > 0) {
    const calc = profit(
      buy,
      Math.round(amount / 100) * 100,
      cfg.rate,
      cfg.cost,
      cfg.goal,
    );
    return (
      <div class="advice warn">
        <b>
          {calc.net <= 0
            ? "Прибыли нет"
            : calc.roi >= cfg.goal
              ? "Есть запас по цене"
              : "Ниже цели по доходности"}
        </b>
        <p>
          Если продать за {rounded(amount)}, результат {rub(calc.net)}. Это
          расчёт по ценам США. Для рекомендации по России добавьте три
          сопоставимых объявления.
        </p>
      </div>
    );
  }
  const [title, cls] = !m.reliable
    ? ["Недостаточно данных", ""]
    : !buy
      ? ["Укажите цену покупки", ""]
      : p.net <= 0
        ? ["Невыгодно", "loss"]
        : p.roi >= cfg.goal
          ? ["Выгодно покупать", "good"]
          : ["С осторожностью", "warn"];
  return (
    <div class={"advice " + cls}>
      <b>{title}</b>
      <p>
        {!m.reliable
          ? m.stale
            ? "Последние цены старше 30 дней."
            : m.current.length >= 3
              ? "Цены различаются больше чем вдвое. Проверьте варианты."
              : "Нужно 3 свежих объявления за 30 дней по этому выпуску и состоянию."
          : buy
            ? "При продаже за " +
              rub(m.median) +
              " прибыль " +
              rub(p.net) +
              " · " +
              p.roi.toFixed(1) +
              "% при цели " +
              cfg.goal +
              "%."
            : "Предельная закупка для цели " +
              cfg.goal +
              "% — " +
              rub(Math.max(0, p.max))}
      </p>
    </div>
  );
}
function ForeignPrice({ c }: { c: Car }) {
  const e = estimates.get(c.id);
  if (!e || !guide) return null;
  const descriptions = [
    "Артикул совпал с записью в справочнике.",
    "Совпадают модель и выпуск. Проверьте декор и цвет.",
    "Вариант точно не определён. Указана цена модели этого года по доступным вариантам.",
    "Для этого выпуска нет отдельной цены. Ориентир по другим вариантам этой модели.",
    "Для модели нет цены. Показана медиана серии.",
    "Для модели нет цены. Показана медиана категории за близкие годы.",
  ];
  return (
    <section class="foreign">
      <div class="row">
        <small>
          {e.grade >= 4
            ? "Медиана группы · США"
            : "Справочник США · в упаковке"}
        </small>
        <span class="tag">{gradeLabel[e.grade]}</span>
      </div>
      <h2>
        {e.grade >= 2 ? "≈ " : ""}
        {rounded(e.amount)}
      </h2>
      <p>
        {descriptions[e.grade]}{" "}
        {e.grade >= 3 && "В выборке " + e.sample + " шт."}
      </p>
      {e.flag && (
        <b class="negative">
          Необычно высокая оценка. Сначала проверьте объявления.
        </b>
      )}
      <details>
        <summary>Как посчитано</summary>
        <p>
          Оценка в долларах пересчитана по курсу ЦБ РФ за {date(guide.fx.date)}.
          Один доллар —{" "}
          {guide.fx.rate.toLocaleString("ru-RU", { maximumFractionDigits: 4 })}{" "}
          ₽. Без доставки и комиссий.
        </p>
        {e.grade < 3 && (
          <small>
            Проверено {date(e.checked)}
            {e.updated ? " · Источник обновлён " + date(e.updated) : ""}
          </small>
        )}
        {e.grade === 3 && (
          <small>
            Пример из выборки · {e.sku} · {e.year}
          </small>
        )}
        <div class="links">
          <Link href={e.source}>Hall’s Guide</Link>
          <Link href="https://www.cbr.ru/currency_base/daily/">Курс ЦБ</Link>
        </div>
      </details>
    </section>
  );
}
function Detail({ c }: { c: Car }) {
  const [cond, change] = useState(conditions[0]),
    [modal, open] = useState(""),
    [buy, setBuy] = useState("");
  const estimate = cond === conditions[0] ? estimates.get(c.id) : undefined;
  const m = mkt(c, cond),
    st = storesFor(c.id, cond);
  const sales = s.items.filter(
    (i) => i.car === c.id && i.sold && i.condition === cond,
  );
  const history = prices()
    .filter((q) => q.car === c.id && q.condition === cond && !q.store)
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <Head title="Карточка модели" extra={<Star c={c} />} />
      <div class="detail">
        <div class="box info">
          <button
            type="button"
            class="big-photo"
            aria-label="Увеличить фото"
            onClick={() => open("enlarge")}
          >
            <Picture
              key={c.id}
              c={c}
              actual
              pic={s.items.find((i) => i.car === c.id && i.pic)?.pic}
            />
          </button>
          {modal === "enlarge" && (
            <Dialog title={c.name} close={() => open("")}>
              <div class="big-photo enlarged">
                <Picture c={c} actual />
              </div>
              <p>
                {c.sku} · {c.year} · {c.color}
              </p>
            </Dialog>
          )}
          <div class="row">
            <span class={"tag " + c.kind}>{c.kind}</span>
            <small>
              {c.year} · {c.sku}
            </small>
          </div>
          <h1>{c.name}</h1>
          <p>
            {c.series} {c.no && " · №" + c.no}
          </p>
          <p>
            {c.color || "Цвет не указан"}{" "}
            {colorNames[colorRu(c.color)] &&
              " · " + colorNames[colorRu(c.color)]}
          </p>
          <div class="links">
            {images[c.id] && (
              <Link href={photoCredit(images[c.id]).url}>
                {photoCredit(images[c.id]).title}
              </Link>
            )}
            {c.img && (
              <Link
                href={
                  "https://hotwheels.fandom.com/wiki/File:" +
                  c.img.split("/").at(-1)
                }
              >
                Фото Wiki
              </Link>
            )}
            <Link href={"https://www.google.com/search?tbm=isch&q=" + qstr(c)}>
              Сверить по фото
            </Link>
          </div>
          <button class="primary wide" onClick={() => open("item")}>
            <Plus size={19} />В мой гараж{" "}
            {inGarage(c.id) > 0 && "· уже " + inGarage(c.id)}
          </button>
        </div>
        <div class="box">
          <div class="row">
            <h2>Оценка покупки</h2>
            <button
              class="icon"
              aria-label="Обновить цену"
              onClick={() => refresh()}
            >
              <RefreshCw size={19} />
            </button>
          </div>
          <Select
            name="cond"
            label="Состояние"
            opts={conditions}
            val={cond}
            on={change}
          />
          {estimate && <ForeignPrice c={c} />}
          <small>
            {s.settings.city || "Россия"} · {m.current.length} объявл.{" "}
            {m.all.length > 0 && " · " + date(m.all[0].date)}
          </small>
          <h1>
            {m.median ? rub(m.median) : <small>Цен объявлений пока нет</small>}{" "}
            {m.median > 0 && <small>{m.stale ? "архив" : "медиана"}</small>}
          </h1>
          {m.median > 0 && (
            <small>
              Диапазон предложений {rub(m.min)} — {rub(m.max)}
            </small>
          )}
          <Field
            name="buy"
            label="Цена на полке, ₽"
            val={buy}
            on={setBuy}
            required={false}
          />
          <Recommendation c={c} buy={cash(buy)} cond={cond} />
          <button
            class="soft wide"
            onClick={() =>
              go(
                "calc/" +
                  encodeURIComponent(c.id) +
                  "/" +
                  (cash(buy) || 0) +
                  "/" +
                  conditions.indexOf(cond),
              )
            }
          >
            <Calculator size={19} />
            Рассчитать прибыль
          </button>
          <button class="soft" onClick={() => open("batch")}>
            <ImageIcon size={18} />
            Цены со скриншота Авито
          </button>
          {modal === "batch" && (
            <PriceCapture c={c} cond={cond} close={() => open("")} />
          )}
          <div class="links">
            <Link href={avito(c)}>Искать на Авито</Link>
            <button class="text" onClick={() => open("quote")}>
              + Цена
            </button>
          </div>
        </div>
      </div>
      {history.length > 0 && (
        <>
          <Title>История объявлений</Title>
          <div class="box">
            {history.map((q) => (
              <Offer q={q} remove />
            ))}
          </div>
        </>
      )}
      {sales.length > 0 && (
        <>
          <Title>Мои продажи</Title>
          {sales.map((x) => (
            <div class="row box">
              <span>
                {date(x.soldAt!)} · {x.qty} шт.
              </span>
              <b>{rub(x.sold!)} / шт.</b>
            </div>
          ))}
        </>
      )}
      <Title action="Добавить" click={() => open("store")}>
        Магазины
      </Title>
      <div class="box">
        {!st.length && <p>Цены для этого выпуска пока не добавлены.</p>}
        {st.map((q) => (
          <Offer q={q} remove />
        ))}
        <Link href={shop(c)}>Найти на Яндекс Маркете</Link>
      </div>
      {modal === "item" && (
        <ItemForm c={c} cond={cond} buy={cash(buy)} close={() => open("")} />
      )}
      {["store", "quote"].includes(modal) && (
        <QuoteForm
          store={modal === "store"}
          c={c}
          cond={cond}
          close={() => open("")}
        />
      )}
    </>
  );
}
function Calc({ c, buy, cond }: { c?: Car; buy: number; cond: string }) {
  const [pick, setPick] = useState(false),
    [add, setAdd] = useState(false),
    cfg = s.settings;
  const ref = c && cond === conditions[0] ? usable(estimates.get(c.id)) : 0;
  const m = c && mkt(c, cond),
    [v, set] = useState({
      buy: buy ? String(buy / 100) : "",
      sale:
        m?.median && !m.stale
          ? String(m.median / 100)
          : ref
            ? String(Math.round(ref / 100))
            : "",
      rate: String(cfg.rate),
      pack: "",
      ship: "",
      extra: String(cfg.cost / 100),
      goal: String(cfg.goal),
    });
  const field = (k: keyof typeof v, label: string) => (
    <Field
      label={label}
      name={k}
      val={v[k]}
      max={k === "rate" ? 99.99 : 9999999}
      required={false}
      on={(n) => set({ ...v, [k]: n })}
    />
  );
  const b = cash(v.buy),
    a = cash(v.sale),
    cost = cash(v.pack) + cash(v.ship) + cash(v.extra),
    p = profit(b, a, +v.rate, cost, +v.goal);
  const valid =
    Object.values(v).every((n) => +n >= 0 && +n <= 9999999) && +v.rate < 100;
  return (
    <>
      <Head title="Калькулятор" />
      <div class="box">
        {c ? (
          <Mini
            c={c}
            action={() => setPick(true)}
            sub={c.sku + " · " + cond + " · Сменить"}
          />
        ) : (
          <button class="text" onClick={() => setPick(true)}>
            <Search size={18} />
            Выбрать машинку
          </button>
        )}
        {c && (
          <small>
            {m?.median && !m.stale
              ? "Медиана объявлений " +
                rub(m.median) +
                " · " +
                m.current.length +
                " шт."
              : ref
                ? "Подставлен ориентир США, пересчитанный в ₽. Уточните цену для своего города."
                : "Нет свежих цен. Укажите свою цену продажи."}
          </small>
        )}
        <div class="pair">
          {field("buy", "Покупка, ₽")}
          {field("sale", "Продажа, ₽")}
          {field("rate", "Комиссия, %")}
          {field("pack", "Упаковка, ₽")}
          {field("ship", "Моя доставка, ₽")}
          {field("extra", "Прочие расходы, ₽")}
        </div>
        {field("goal", "Желаемая доходность, %")}
      </div>
      <div class="box summary">
        {valid ? (
          <>
            <small>Расчётная прибыль</small>
            <h1 class={p.net > 0 ? "positive" : "negative"}>
              {a && b ? rub(p.net) : "—"}
            </h1>
            {[
              [
                "Доходность",
                b && a
                  ? p.roi.toLocaleString("ru-RU", {
                      maximumFractionDigits: 1,
                    }) + "%"
                  : "—",
              ],
              ["Комиссия", rub(p.fee)],
              ["Безубыточность", b ? rub(p.even) : "—"],
              ["Продажа для цели", b ? rub(p.target) : "—"],
              ["Максимальная закупка", a && p.max >= 0 ? rub(p.max) : "—"],
            ].map(([l, n]) => (
              <div class="row line">
                <span>{l}</span>
                <b>{n}</b>
              </div>
            ))}
            <small>
              Целевая цена рассчитана из ваших расходов. Она не гарантирует
              продажу.
            </small>
            {c && (
              <button class="primary wide" onClick={() => setAdd(true)}>
                Добавить в гараж
              </button>
            )}
          </>
        ) : (
          <p>Проверьте суммы. Комиссия должна быть меньше 100%.</p>
        )}
      </div>
      {pick && (
        <Picker
          close={() => setPick(false)}
          on={(x) => {
            setPick(false);
            go("calc/" + encodeURIComponent(x.id) + "/" + (b || 0) + "/0");
          }}
        />
      )}
      {add && c && (
        <ItemForm
          c={c}
          cond={cond}
          buy={b}
          target={a || p.target}
          close={() => setAdd(false)}
        />
      )}
    </>
  );
}
async function resize(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let c = document.createElement("canvas"),
      scale = Math.min(1, 900 / Math.max(img.width, img.height));
    c.width = img.width * scale;
    c.height = img.height * scale;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}
function ItemForm({
  c,
  cond,
  buy = 0,
  target,
  item,
  close,
}: {
  c: Car;
  cond: string;
  buy?: number;
  target?: number;
  item?: Item;
  close: () => void;
}) {
  const [pic, setPic] = useState(item?.pic),
    [pending, wait] = useState(false);
  const m = mkt(c, cond);
  return (
    <Dialog title={item ? "Изменить покупку" : "В мой гараж"} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = fields(e);
          const row: Item = {
            id: item?.id || uid(),
            car: c.id,
            buy: cash(f.buy),
            target: cash(f.target),
            qty: +f.qty,
            condition: f.cond,
            date: f.date,
            pic,
          };
          save(
            { items: [row, ...s.items.filter((x) => x.id !== row.id)] },
            "Покупка сохранена",
          );
          close();
        }}
      >
        <b>
          {c.name} · {c.sku}
        </b>
        <div class="pair">
          <Field
            label="Покупка, ₽ / шт."
            name="buy"
            val={item ? item.buy / 100 : buy / 100 || ""}
          />
          <Field
            label="План, ₽ / шт."
            name="target"
            val={
              item
                ? item.target / 100
                : (target || (m.reliable ? m.median : 0)) / 100 || ""
            }
            required={false}
          />
          <Field
            label="Количество"
            name="qty"
            val={item?.qty || 1}
            min={1}
            max={999}
            step="1"
          />
          <label>
            Дата покупки
            <input
              type="date"
              name="date"
              value={item?.date || dateNow()}
              max={dateNow()}
              required
            />
          </label>
        </div>
        <Select
          name="cond"
          label="Состояние"
          opts={conditions}
          val={item?.condition || cond}
        />
        <label class="soft file">
          <ImageIcon size={18} />
          {pending ? "Обработка…" : pic ? "Заменить фото" : "Добавить фото"}
          <input
            type="file"
            accept="image/*"
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              if (file) {
                wait(true);
                try {
                  setPic(await resize(file));
                } catch {
                  alert("Не удалось прочитать фото");
                } finally {
                  wait(false);
                }
              }
            }}
          />
        </label>
        {pic && (
          <div class="row">
            <img class="thumb" src={pic} />
            <button
              type="button"
              class="text"
              onClick={() => setPic(undefined)}
            >
              Убрать фото
            </button>
          </div>
        )}
        <button class="primary" disabled={pending}>
          Сохранить
        </button>
        {item && (
          <button
            type="button"
            class="text"
            onClick={() => {
              if (confirm("Удалить эту покупку?")) {
                save({ items: s.items.filter((x) => x.id !== item.id) });
                close();
              }
            }}
          >
            Удалить покупку
          </button>
        )}
      </form>
    </Dialog>
  );
}
function Sell({ item, close }: { item: Item; close: () => void }) {
  return (
    <Dialog title="Записать продажу" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          let f = fields(e),
            n = +f.qty;
          let left = s.items.filter((x) => x.id !== item.id);
          if (n < item.qty) left.unshift({ ...item, qty: item.qty - n });
          save(
            {
              items: [
                {
                  ...item,
                  id: uid(),
                  qty: n,
                  sold: cash(f.sold),
                  expenses: cash(f.cost),
                  soldAt: f.date,
                  rate: +f.rate,
                },
                ...left,
              ],
            },
            "Продажа сохранена",
          );
          close();
        }}
      >
        <p>{lookup(item.car).name}</p>
        <div class="pair">
          <Field
            name="sold"
            label="Продажа, ₽ / шт."
            val={item.target / 100 || ""}
            min={0.01}
          />
          <Field
            name="qty"
            label="Количество"
            min={1}
            step="1"
            max={item.qty}
            val={1}
          />
          <Field
            name="rate"
            label="Комиссия, %"
            max={99.99}
            val={s.settings.rate}
          />
          <Field
            name="cost"
            label="Расходы, ₽ / шт."
            val={s.settings.cost / 100}
          />
        </div>
        <label>
          Дата продажи
          <input
            type="date"
            name="date"
            min={item.date}
            max={dateNow()}
            required
            value={dateNow()}
          />
        </label>
        <button class="primary">Подтвердить продажу</button>
      </form>
    </Dialog>
  );
}
const total = (rows: Item[], value: (i: Item) => number) =>
  rows.reduce((a, i) => a + value(i) * i.qty, 0);
function Garage() {
  const [tab, change] = useState(0),
    [pick, choose] = useState(false),
    [add, setAdd] = useState<Car>(),
    [edit, setEdit] = useState<Item>(),
    [sell, setSell] = useState<Item>(),
    [q, setQ] = useState("");
  const stock = s.items.filter((i) => !i.sold),
    sold = s.items.filter((i) => i.sold);
  const est = (i: Item) => {
    let m = market(prices(), i.car, i.condition, s.settings.city);
    return i.target || (m.reliable ? m.median : 0);
  };
  const known = stock.filter(est),
    cfg = s.settings;
  const actual = (i: Item) =>
    profit(i.buy, i.sold!, i.rate!, i.expenses!, 0).net;
  const rows = (tab ? sold : stock).filter((i) =>
    tokens(q).every((t) => lookup(i.car).hay.includes(t)),
  );
  return (
    <>
      <Head
        title="Мой гараж"
        extra={
          <button
            aria-label="Добавить покупку"
            class="icon accent"
            onClick={() => choose(true)}
          >
            <Plus />
          </button>
        }
      />
      <button class="soft wide" onClick={() => go("community")}>Аккаунт и рейтинг</button>
      <div class="stats">
        <div>
          <small>В гараже</small>
          <b>{inGarage()} шт.</b>
        </div>
        <div>
          <small>Вложено в остаток</small>
          <b>{rub(total(stock, (i) => i.buy))}</b>
        </div>
        <div>
          <small>Стоимость по плану</small>
          <b>{known.length ? rub(total(known, est)) : "—"}</b>
        </div>
        <div>
          <small>Прогноз прибыли</small>
          <b>
            {known.length
              ? rub(
                  total(
                    known,
                    (i) => profit(i.buy, est(i), cfg.rate, cfg.cost, 0).net,
                  ),
                )
              : "—"}
          </b>
        </div>
        <div>
          <small>Продано</small>
          <b>{total(sold, () => 1)} шт.</b>
        </div>
        <div>
          <small>Прибыль от продаж</small>
          <b>{rub(total(sold, actual))}</b>
        </div>
      </div>
      {known.length !== stock.length && (
        <small class="note">
          Без оценки ·{" "}
          {total(
            stock.filter((i) => !est(i)),
            () => 1,
          )}{" "}
          шт. В прогноз входят покупки с планом или надёжной медианой.
        </small>
      )}
      <div class="chips">
        {["В наличии", "Продано"].map((l, i) => (
          <button onClick={() => change(i)} class={tab === i ? "selected" : ""}>
            {l}
          </button>
        ))}
      </div>
      {!!s.items.length && <SearchBox value={q} change={setQ} />}
      {!rows.length && (
        <Empty
          icon={Warehouse}
          title={
            q ? "Совпадений нет" : tab ? "Продаж ещё нет" : "Гараж пока пуст"
          }
        >
          {!tab && (
            <>
              <p>Выберите выпуск и запишите цену покупки.</p>
              <button class="primary" onClick={() => choose(true)}>
                Добавить машинку
              </button>
            </>
          )}
        </Empty>
      )}
      {rows.map((i) => (
        <div class="box" key={i.id}>
          <Mini
            c={lookup(i.car)}
            pic={i.pic}
            action={() => view(lookup(i.car))}
          />
          <small>
            {i.condition} · {date(i.soldAt || i.date)} · {i.qty} шт.
          </small>
          <div class="row">
            <span>Покупка за шт.</span>
            <b>{rub(i.buy)}</b>
          </div>
          {i.sold ? (
            <>
              <div class="row">
                <span>Продажа за шт.</span>
                <b>{rub(i.sold)}</b>
              </div>
              <div class="row">
                <span>Прибыль всего</span>
                <b>{rub(actual(i) * i.qty)}</b>
              </div>
              <button
                class="text"
                onClick={() => {
                  if (confirm("Вернуть покупку в гараж?"))
                    save({
                      items: s.items.map((x) =>
                        x === i
                          ? { ...i, sold: undefined, soldAt: undefined }
                          : x,
                      ),
                    });
                }}
              >
                Отменить продажу
              </button>
            </>
          ) : (
            <>
              <div class="row">
                <span>План за шт.</span>
                <b>{est(i) ? rub(est(i)) : "—"}</b>
              </div>
              <div class="pair">
                <button class="soft" onClick={() => setEdit(i)}>
                  Изменить
                </button>
                <button class="primary" onClick={() => setSell(i)}>
                  Продать
                </button>
              </div>
            </>
          )}
        </div>
      ))}
      {pick && (
        <Picker
          close={() => choose(false)}
          on={(c) => {
            choose(false);
            setAdd(c);
          }}
        />
      )}
      {(add || edit) && (
        <ItemForm
          item={edit}
          cond={edit?.condition || conditions[0]}
          c={add || lookup(edit!.car)}
          close={() => {
            setAdd(undefined);
            setEdit(undefined);
          }}
        />
      )}
      {sell && <Sell item={sell} close={() => setSell(undefined)} />}
    </>
  );
}
function Shops() {
  const [q, set] = useState(""),
    [pick, choose] = useState(false),
    [add, store] = useState<Car>();
  const rows = latest(prices().filter((v) => v.store && find(v.car))).filter(
    (v) =>
      tokens(q).every((t) =>
        (norm(v.source + " " + v.city) + " " + lookup(v.car).hay).includes(t),
      ),
  );
  return (
    <>
      <Head
        title="Магазины"
        extra={
          <button
            class="icon"
            aria-label="Добавить цену магазина"
            onClick={() => choose(true)}
          >
            <Plus />
          </button>
        }
      />
      <SearchBox value={q} change={set} />
      {!rows.length && (
        <Empty title="Нет цен магазинов" icon={Store}>
          <p>Сохраните цену и наличие для сравнения с объявлениями.</p>
        </Empty>
      )}
      <button class="primary wide" onClick={() => choose(true)}>
        Добавить цену магазина
      </button>
      {rows.map((q) => (
        <div class="box">
          <Offer q={q} remove />
        </div>
      ))}
      {pick && (
        <Picker
          close={() => choose(false)}
          on={(c) => {
            choose(false);
            store(c);
          }}
        />
      )}
      {add && (
        <QuoteForm
          c={add}
          store
          cond={conditions[0]}
          close={() => store(undefined)}
        />
      )}
    </>
  );
}

function NewCar() {
  return (
    <>
      <Head title="Своя модель" />
      <form
        class="box"
        onSubmit={(e) => {
          e.preventDefault();
          let f = fields(e);
          if (!f.name.trim()) return;
          let c = makeCar([
            uid(),
            f.name.trim(),
            f.sku.trim().toUpperCase() || "Без артикула",
            +f.year,
            f.series,
            "Мои модели",
            f.color,
            "",
            "",
          ]);
          save({ custom: [c, ...s.custom] });
          view(c);
        }}
      >
        <label>
          Название
          <input name="name" required maxLength={100} />
        </label>
        <div class="pair">
          <Field
            name="year"
            label="Год"
            step="1"
            min={1968}
            max={2099}
            val={new Date().getFullYear()}
          />
          <label>
            Артикул
            <input name="sku" maxLength={25} />
          </label>
        </div>
        <label>
          Цвет
          <input name="color" maxLength={48} />
        </label>
        <label>
          Серия
          <input name="series" maxLength={80} />
        </label>
        <button class="primary">Создать карточку</button>
      </form>
    </>
  );
}
function SettingsPage() {
  const cfg = s.settings;
  function exportData() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ version: 1, data: s })], {
        type: "application/json",
      }),
    );
    a.download = "garage-" + dateNow() + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  async function restore(file: File) {
    try {
      const { version, data } = JSON.parse(await file.text());
      if (version !== 1 || !validState(data)) throw Error();
      const ids = new Set(cars.concat(data.custom).map((c) => c.id));
      if (data.items.some((x: Item) => !ids.has(x.car))) throw Error();
      if (confirm("Заменить текущий гараж, цены и настройки данными из файла?"))
        save(data, "Копия восстановлена");
    } catch {
      toast("Не удалось прочитать резервную копию");
    }
  }
  return (
    <>
      <Head title="Настройки" />
      <form
        class="box"
        onSubmit={(e) => {
          e.preventDefault();
          let f = fields(e);
          save(
            {
              settings: {
                theme: f.theme,
                city: f.city.trim(),
                goal: +f.goal,
                rate: +f.rate,
                cost: cash(f.cost),
              },
            },
            "Настройки сохранены",
          );
        }}
      >
        <label>
          Тема
          <select name="theme" value={cfg.theme}>
            <option value="light">Светлая</option>
            <option value="dark">Тёмная</option>
            <option value="system">Как на устройстве</option>
          </select>
        </label>
        <label>
          Город для сравнения
          <input
            name="city"
            placeholder="Вся Россия"
            maxLength={60}
            value={cfg.city}
          />
        </label>
        <div class="pair">
          <Field label="Комиссия, %" name="rate" max={99.99} val={cfg.rate} />
          <Field label="Расходы, ₽ / шт." name="cost" val={cfg.cost / 100} />
        </div>
        <Field label="Минимальная доходность, %" name="goal" val={cfg.goal} />
        <button class="primary">Сохранить</button>
      </form>
      <div class="box">
        <h2>Зарубежные цены</h2>
        {guide && (
          <>
            <p>
              В справочнике сопоставлено{" "}
              {count(Object.keys(guide.quotes).length)} выпусков и моделей. Для
              остальных показаны отдельные ориентиры по похожим выпускам или
              группам, если есть выборка.
            </p>
            <small>
              Курс ЦБ от {date(guide.fx.date)} ·{" "}
              {guide.fx.rate.toLocaleString("ru-RU", {
                maximumFractionDigits: 4,
              })}{" "}
              ₽ за доллар. Проверка курса каждый день. Оценки по группам не
              подставляются в калькулятор.
            </small>
          </>
        )}
        <div class="links">
          <Link href="https://www.hallsguide.com/price-guide-index/">
            Hall’s Guide
          </Link>
          <Link href="https://hotwheelsdb.com/">HotWheelsDB</Link>
        </div>
        <h2>Цены в России</h2>
        <p>
          {feed.length
            ? "Загружено записей · " + feed.length + " · " + date(checked)
            : "Локальные цены берутся из добавленных объявлений. Цены США отображаются отдельно."}
        </p>
        <small>
          Наблюдения за 30 дней. Одинаковые ссылки учитываются один раз. В
          оценку не входят магазины, личные продажи и другие состояния упаковки.
        </small>
        <button class="soft" onClick={() => refresh()}>
          <RefreshCw size={17} />
          Проверить обновления
        </button>
        <label class="soft file">
          <Upload size={17} />
          Импорт цен JSON
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              try {
                let rows = JSON.parse(await e.currentTarget.files![0].text());
                if (
                  !Array.isArray(rows) ||
                  !rows.every((q) => validQuote(q) && find(q.car))
                )
                  throw Error();
                const merged = new Map(
                  [...s.quotes, ...rows].map((q) => [q.id, q]),
                );
                save({ quotes: Array.from(merged.values()) }, "Цены загружены");
              } catch {
                toast("Проверьте формат файла с ценами");
              }
            }}
          />
        </label>
      </div>
      <div class="box">
        <h2>Данные гаража</h2>
        <p>
          Данные хранятся в этом браузере. Скачайте копию перед очисткой данных
          сайта или сменой устройства.
        </p>
        <button class="soft" onClick={exportData}>
          <Download size={18} />
          Скачать копию
        </button>
        <label class="soft file">
          <Upload size={18} />
          Восстановить из файла
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) void restore(f);
            }}
          />
        </label>
        {api && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sync(fields(e).token);
            }}
          >
            <h3>Частная синхронизация</h3>
            <small>{status}</small>
            <label>
              Ключ владельца
              <input type="password" name="token" autoComplete="off" />
            </label>
            <button class="primary">Синхронизировать</button>
            {conflict &&
              (["pull", "push"] as const).map((x) => (
                <button
                  type="button"
                  class="soft"
                  onClick={() => {
                    if (confirm("Заменить выбранную копию?"))
                      void sync(undefined, x);
                  }}
                >
                  {x === "pull"
                    ? "Загрузить с сервера"
                    : "Заменить серверную копию"}
                </button>
              ))}
          </form>
        )}
      </div>
      <div class="box">
        <h2>О приложении</h2>
        <p>
          Для установки на iPhone откройте сайт в Safari и выберите «Поделиться»
          → «На экран Домой». Для работы без сети дождитесь первой полной
          загрузки.
        </p>
        <p>
          Независимый каталог. Hot Wheels — товарный знак Mattel. Снимки сканера
          обрабатываются на устройстве. Для просмотра внешних фото браузер
          обращается к серверу изображений.
        </p>
        <small>
          {count(cars.length)} выпусков. Адаптация данных участников Hot Wheels
          Wiki и Wheel Wonderland по CC BY-SA 3.0. Фотографии принадлежат их
          авторам. Иллюстрации подборки созданы с помощью ИИ и могут отличаться
          от оригинала.
        </small>
        <Link href="https://github.com/JohnyKiska/hotwheels-fandom-archive">
          Архив Hot Wheels Wiki
        </Link>
        <Link href="https://www.wheelwonderland.com/en/sources/">
          Wheel Wonderland
        </Link>
        <Link href="https://creativecommons.org/licenses/by-sa/3.0/">
          CC BY-SA 3.0
        </Link>
      </div>
    </>
  );
}
function App() {
  const [page, id, buy, cond] = location.hash.slice(1).split("/");
  let c: Car | undefined;
  try {
    c = id ? find(decodeURIComponent(id)) : undefined;
  } catch {
    c = undefined;
  }
  const active = ["likes", "car", "new"].includes(page)
    ? "catalog"
    : tabs.find((t) => page === t[0])?.[0] || "home";
  const main =
    page === "catalog" || page === "likes" ? (
      <Catalog likes={page === "likes"} />
    ) : page === "history" ? (
      <>
        <Head title="История" />
        {!s.recent.length && (
          <Empty icon={History} title="Здесь появятся просмотренные модели" />
        )}
        {s.recent
          .map(find)
          .filter(Boolean)
          .map((x) => (
            <Mini c={x!} action={() => view(x!)} />
          ))}
      </>
    ) : page === "community" ? (
      <><Head title="Аккаунт и рейтинг" /><Community /></>
    ) : page === "settings" ? (
      <SettingsPage />
    ) : page === "new" ? (
      <NewCar />
    ) : page === "scan" ? (
      <Scanner Picture={Picture} view={view} search={homeSearch} back={back} />
    ) : page === "garage" ? (
      <Garage />
    ) : page === "shops" ? (
      <Shops />
    ) : page === "calc" ? (
      <Calc
        c={c}
        buy={Number(buy) || 0}
        cond={conditions[Number(cond)] || conditions[0]}
      />
    ) : c ? (
      <Detail c={c} />
    ) : (
      <Home />
    );
  return (
    <>
      <main
        key={location.hash}
        class={
          active === "home" && !["shops", "settings", "history"].includes(page)
            ? "home"
            : ""
        }
      >
        {!online && (
          <div class="offline">
            <WifiOff size={16} />
            Без сети · сохранённые данные
          </div>
        )}
        {main}
      </main>
      <nav>
        <div>
          {tabs.map(([path, label, Icon]) => (
            <button
              aria-current={path === active ? "page" : undefined}
              class={path}
              onClick={() => {
                if (path === page) {
                  window.scrollTo(0, 0);
                } else {
                  if (path === "catalog") scrollY = 0;
                  go(path);
                }
              }}
            >
              <i>
                <Icon size={path === "scan" ? 27 : 22} strokeWidth={2} />
              </i>
              {label}
            </button>
          ))}
        </div>
      </nav>
      {notice && (
        <div role="status" class="toast">
          {notice}
        </div>
      )}
    </>
  );
}
function draw() {
  const dark =
    s.settings.theme === "dark" ||
    (s.settings.theme === "system" &&
      matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document
    .querySelector("meta[name=theme-color]")!
    .setAttribute("content", dark ? "#121315" : "#f5f6f8");
  render(<App />, root);
}
history.scrollRestoration = "manual";
window.addEventListener("hashchange", (e) => {
  if (e.oldURL.endsWith("#catalog")) scrollY = window.scrollY;
  if (!history.state) history.replaceState({ hw: true }, "");
  window.scrollTo(0, 0);
  draw();
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () =>
  draw(),
);
init(() => {
  root.querySelector(".loading")?.remove();
  draw();
}).catch((e) => {
  console.error(e);
  root.innerHTML =
    '<div class="loading">Не удалось загрузить каталог. Проверьте доступ к сети и хранилищу браузера. <a href="./">Повторить</a></div>';
});

function PriceCapture({
  c,
  cond,
  close,
}: {
  c: Car;
  cond: string;
  close: () => void;
}) {
  const [pending, wait] = useState(false),
    [raw, setRaw] = useState(""),
    [msg, info] = useState("");
  const vals = raw
    .split(/[,;\n]+/)
    .map((x) => x.replace(/\s+/g, ""))
    .filter((x) => /^\d{1,7}$/.test(x) && +x > 0)
    .map(cash);
  return (
    <Dialog title="Сравнить цены Авито" close={close}>
      <p>
        {c.name} · {c.sku} · {cond} · {s.settings.city || "Россия"}
      </p>
      <p>
        Откройте поиск и сделайте снимок экрана с объявлениями. Выберите его
        здесь или впишите цены за одну машинку.
      </p>
      <Link href={avito(c)}>Открыть Авито</Link>
      <label class="soft file">
        <Upload size={19} />
        {pending ? "Ищу цены…" : "Считать цены со скриншота"}
        <input
          disabled={pending}
          type="file"
          accept="image/*"
          onChange={async (e) => {
            const file = e.currentTarget.files?.[0];
            if (!file) return;
            e.currentTarget.value = "";
            wait(true);
            try {
              const canvas = await fromFile(file),
                w = await ocr();
              const text = (await w.recognize(canvas)).data.text;
              const found = [
                ...text.matchAll(
                  /(?:^|\s)(\d{1,3}(?:[ \u00a0]\d{3})|\d{2,6})\s*(?:₽|[PpРр]|руб\.?|RUB)(?=$|\s)/gm,
                ),
              ].map((x) => x[1].replace(/\s/g, ""));
              setRaw(found.join("\n"));
              info(
                found.length
                  ? "Проверьте распознанные суммы. Удалите наборы, дубли и другие выпуски."
                  : "Суммы с символом рубля не распознаны. Впишите их вручную.",
              );
            } catch {
              info("Не удалось прочитать скриншот. Введите суммы вручную.");
            } finally {
              wait(false);
            }
          }}
        />
      </label>
      {msg && <p>{msg}</p>}
      <label>
        Цены в целых рублях, по одной на строку
        <textarea
          rows={4}
          value={raw}
          onInput={(e) => setRaw(e.currentTarget.value)}
          placeholder={"Цена 1\nЦена 2\nЦена 3"}
        />
      </label>
      <small>
        Будет добавлено · {vals.length}. Учитывайте только разные объявления в
        одинаковом состоянии. Полученные суммы являются ценами предложения.
      </small>
      <button
        class="primary"
        disabled={!vals.length || pending}
        onClick={() => {
          const additions = vals.map((price) => ({
            id: uid(),
            car: c.id,
            price,
            date: dateNow(),
            condition: cond,
            city: s.settings.city,
            url: "",
            source: "Авито · вручную",
          }));
          save({ quotes: [...s.quotes, ...additions] }, "Цены добавлены");
          close();
        }}
      >
        Подтвердить цены
      </button>
    </Dialog>
  );
}
function Profile({ c }: { c: Car }) {
  const palette: Record<string, string> = {
    red: "#e34538",
    blue: "#3674c6",
    white: "#e5e9f1",
    black: "#30353d",
    pink: "#e97cb2",
    yellow: "#f3bf30",
    green: "#399060",
    gray: "#9097a0",
    grey: "#9097a0",
    silver: "#b7c3ca",
    purple: "#9057bd",
    gold: "#bf9354",
    brown: "#8c5734",
    orange: "#f17c2f",
    giallo: "#f6c016",
    rosso: "#d0392b",
    magenta: "#d83986",
  };
  const color = palette[colorRu(c.color)] || "#929fae";
  const type = /truck|pickup|f-150|silverado|tacoma|hilux|ram 1500/i.test(
    c.name,
  )
    ? 1
    : /wagon|van|jeep|land rover|bronco|cruiser|rover|bus|suv/i.test(c.name)
      ? 2
      : /mustang|charger|challenger|camaro|shelby|corvette|chevelle/i.test(
            c.name,
          )
        ? 3
        : 0;
  const roof = [
    "M44 39L72 23Q78 20 90 20H114L157 39Z",
    "M43 39L60 17H104L110 39Z",
    "M37 39L57 16H158L169 39Z",
    "M61 39L77 21H112L147 39Z",
  ][type];
  return (
    <div class="scheme">
      <svg viewBox="0 0 202 78" aria-hidden="true">
        <ellipse cx="101" cy="65" rx="93" ry="3" fill="#8893a1" opacity=".18" />
        <path
          d={roof}
          fill="#343a46"
          stroke={color}
          stroke-width="5"
          stroke-linejoin="round"
        />
        <path d="M92 16L90 41" stroke={color} stroke-width="5" />
        <path
          d={
            type === 0
              ? "M6 57L11 48Q24 38 51 36L172 35L183 32L193 40L189 56L170 61H27Z"
              : "M6 55L9 42L24 37L188 35L194 54L187 60H20Z"
          }
          fill={color}
        />
        <path d="M17 53L182 49L166 56H40Z" opacity=".2" />
        <path d="M13 44L33 41L24 47L10 48Z" fill="#fff" />
        <path d="M182 40H192V45H182Z" fill="#a62120" />
        {[44, 155].map((x) => (
          <g transform={"translate(" + x + " 55)"}>
            <circle r="15" fill="#1e222b" />
            <circle r="9" stroke="#aab4c1" stroke-width="2.5" fill="#525865" />
            {[0, 72, 144, 216, 288].map((a) => (
              <path
                d="M0 0L1 -8"
                stroke="#cdd4db"
                stroke-width="2"
                transform={"rotate(" + a + ")"}
              />
            ))}
          </g>
        ))}
      </svg>
      <small>{c.color || "Фото недоступно"} · схема</small>
    </div>
  );
}
import { Community } from "./community";
