import { estimates, images } from "./store";
import { rounded, gradeLabel, usable, photoUrl } from "./guide";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  Camera,
  Images,
  ScanLine,
  ChevronLeft,
  Check,
  X,
  Search,
} from "lucide-preact";
import { state as s, save, all, find, prices, toast } from "./store";
import { market, rub, profit, type Car } from "./domain";
import { recognize, signature, distance } from "./recognize";
import type { Worker } from "tesseract.js";
let worker: Promise<Worker> | undefined;
export function ocr() {
  if (!worker)
    worker = import("tesseract.js")
      .then(async ({ createWorker, PSM }) => {
        const folder = new URL("./ocr/", location.href).href;
        const w = await createWorker("eng", 1, {
          workerPath: folder + "worker.min.js",
          corePath: folder + "tesseract-core-lstm.wasm.js",
          langPath: folder.slice(0, -1),
          workerBlobURL: false,
        });
        await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
        return w;
      })
      .catch((e) => {
        worker = undefined;
        throw e;
      });
  return worker;
}
type Result = { key: string; items: Car[]; code?: string };
type Marker = { group: Car[]; x: number; y: number };
function frame(img: HTMLVideoElement | HTMLImageElement, live = false) {
  const w = img instanceof HTMLVideoElement ? img.videoWidth : img.naturalWidth,
    h = img instanceof HTMLVideoElement ? img.videoHeight : img.naturalHeight;
  if (!w || !h) throw Error("Камера ещё не готова");
  const canvas = document.createElement("canvas"),
    scale = Math.min(1.6, (live ? 1050 : 1900) / Math.max(w, h));
  canvas.width = w * scale;
  canvas.height = h * scale;
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}
export async function fromFile(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return frame(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}
const previous = new Map<string, Result>();
export function Scanner({
  view,
  search,
  back,
}: {
  view: (c: Car) => void;
  search: (q: string) => void;
  back: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream>(),
    running = useRef(false),
    ended = useRef(false),
    generation = useRef(0),
    last = useRef<number[]>([]);
  const [markers, mark] = useState<Marker[]>([]),
    [ratio, setRatio] = useState(1);
  const [live, setLive] = useState(false),
    [auto, toggle] = useState(false),
    [loading, load] = useState(false),
    [msg, say] = useState(
      "Наведите камеру на название или артикул на обороте упаковки.",
    ),
    [groups, set] = useState<Result[]>([...previous.values()]),
    [words, edit] = useState(""),
    [code, barcode] = useState(""),
    [buy, price] = useState(""),
    [more, expand] = useState("");
  function stop() {
    generation.current++;
    mark([]);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = undefined;
    setLive(false);
    toggle(false);
    last.current = [];
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      ended.current = true;
      stop();
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  async function start() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error();
      const camera = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      if (ended.current) {
        camera.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = camera;
      video.current!.srcObject = camera;
      await video.current!.play();
      setLive(true);
      toggle(true);
      setRatio(video.current!.videoWidth / video.current!.videoHeight || 1);
      say("Наведите камеру на название или артикул.");
      ocr().catch(() => {});
    } catch {
      stop();
      say(
        "Нет доступа к камере. Разрешите доступ в Safari или выберите снимок из галереи.",
      );
    }
  }
  function collect(r: Result[]) {
    for (const g of r.slice().reverse()) {
      previous.delete(g.key);
      previous.set(g.key, g);
    }
    while (previous.size > 25) previous.delete(previous.keys().next().value!);
    set([...previous.values()].reverse());
  }
  function accept(c: Car, bar?: string) {
    if (bar) {
      const ids = s.codes[bar] || [];
      if (
        !ids.includes(c.id) &&
        confirm(
          "Запомнить этот штрихкод как подсказку к выпуску? Один код может относиться к разным машинкам.",
        )
      )
        save({ codes: { ...s.codes, [bar]: [...ids, c.id] } });
    }
    view(c);
  }
  async function read(canvas: HTMLCanvasElement, loop = false) {
    const scan = generation.current;
    const sig = signature(canvas);
    if (loop && last.current.length && distance(last.current, sig) < 8) return;
    last.current = sig;
    if (loop) mark([]);
    say("Читаю упаковку…");
    const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
    let bar = "";
    try {
      bar = new BrowserMultiFormatOneDReader()
        .decodeFromCanvas(canvas)
        .getText();
    } catch {}
    barcode(bar);
    const { data } = await (
      await ocr()
    ).recognize(canvas, {}, loop ? { blocks: true } : undefined);
    if (ended.current || scan !== generation.current) return;
    const text = data.text.trim();
    edit(text.replace(/\s+/g, " ").slice(0, 300));
    const results = recognize(text, all()).map((items) => ({
      items,
      key: items[0].id,
      code: bar,
    }));
    if (loop) {
      const locations: Marker[] = [];
      const seen = new Set<string>();
      for (const block of data.blocks ?? [])
        for (const para of block.paragraphs)
          for (const line of para.lines) {
            if (line.confidence < 45 || locations.length >= 5) continue;
            const group = recognize(
              line.text,
              results.flatMap((result) => result.items),
            )[0];
            if (!group?.length || seen.has(group[0].id)) continue;
            seen.add(group[0].id);
            locations.push({
              group,
              x: (line.bbox.x0 + line.bbox.x1) / (2 * canvas.width),
              y: line.bbox.y0 / canvas.height,
            });
          }
      mark(locations);
    }
    const remembered = (s.codes[bar] || []).map(find).filter(Boolean) as Car[];
    if (remembered.length)
      results.push({ key: bar, items: remembered, code: bar });
    if (!results.length && s.items.some((i) => i.pic)) {
      const photos = await Promise.all(
        s.items
          .filter((x) => x.pic)
          .slice(0, 80)
          .map(async (i) => {
            try {
              let im = new Image();
              im.src = i.pic!;
              await im.decode();
              return {
                c: find(i.car)!,
                d: distance(sig, signature(frame(im))),
              };
            } catch {
              return null;
            }
          }),
      );
      const similar = photos
        .filter((x) => x && x.d < 36)
        .sort((a, b) => a!.d - b!.d)
        .slice(0, 4)
        .map((x) => x!.c);
      if (similar.length)
        results.push({ key: "Похожие фото", items: similar, code: bar });
    }
    if (ended.current || scan !== generation.current) return;
    collect(results);
    say(
      results.length
        ? "Возможные совпадения. Сверьте цвет, год и артикул."
        : bar
          ? "Код найден. Уточните модель по названию."
          : "Модель не определена. Снимите надпись крупнее или найдите вручную.",
    );
  }
  async function run(files?: File[], loop = false) {
    if (running.current) return;
    running.current = true;
    load(true);
    try {
      if (files) {
        for (const f of files.slice(0, 10)) {
          if (ended.current) break;
          await read(await fromFile(f));
        }
      } else await read(frame(video.current!, loop), loop);
    } catch {
      last.current = [];
      say(
        "Не удалось обработать кадр. Проверьте подключение при первой загрузке или используйте поиск.",
      );
      toggle(false);
    } finally {
      running.current = false;
      load(false);
    }
  }
  useEffect(() => {
    if (!live || !auto) return;
    const id = setInterval(() => run(undefined, true), 1550);
    return () => clearInterval(id);
  }, [auto, live]);
  return (
    <>
      <div class="row heading">
        <button class="icon" aria-label="Назад" onClick={back}>
          <ChevronLeft />
        </button>
        <h1>Сканер</h1>
        {live && (
          <button class="icon" aria-label="Выключить камеру" onClick={stop}>
            <X />
          </button>
        )}
      </div>
      <div class={"camera " + (live ? "live" : "")}>
        <div class="scan-preview" style={{ "--video-ratio": ratio }}>
          <video
            ref={video}
            playsInline
            muted
            autoPlay
            onResize={() => {
              const v = video.current;
              if (v?.videoHeight) setRatio(v.videoWidth / v.videoHeight);
            }}
          />
          {live &&
            auto &&
            markers.map(({ group, x, y }) => {
              const car = group[0],
                e = estimates.get(car.id);
              const local = market(
                prices(),
                car.id,
                "В упаковке",
                s.settings.city,
              );
              const value =
                local.median && !local.stale
                  ? rub(local.median) + " · РФ"
                  : e
                    ? (e.grade >= 2 ? "≈ " : "") + rounded(e.amount) + " · США"
                    : "Нет оценки";
              return (
                <button
                  key={car.id}
                  class="scan-overlay"
                  type="button"
                  style={{
                    left: Math.min(78, Math.max(22, x * 100)) + "%",
                    top: Math.min(85, Math.max(2, y * 100)) + "%",
                  }}
                  onClick={() =>
                    group.length === 1 ? view(car) : search(car.name)
                  }
                >
                  {group.length === 1 && images[car.id] && (
                    <img alt="" src={photoUrl(images[car.id])} />
                  )}
                  <span>
                    <b>{car.name}</b>
                    <small>
                      {group.length === 1 ? value : "Уточнить выпуск"}
                    </small>
                  </span>
                </button>
              );
            })}
        </div>
        {!live && (
          <>
            <ScanLine size={60} strokeWidth={1.4} />
            <button class="primary" onClick={start}>
              <Camera size={19} />
              Включить камеру
            </button>
          </>
        )}{" "}
        {live && <i />}
      </div>
      <div class="box">
        <p role="status">{msg}</p>
        {live && (
          <>
            <button class="primary" disabled={loading} onClick={() => run()}>
              {loading ? "Обработка…" : "Проверить кадр"}
            </button>
            <label class="inline">
              <input
                type="checkbox"
                checked={auto}
                onChange={() => toggle(!auto)}
              />
              Автоматически при смене кадра
            </label>
          </>
        )}
        <label class="soft file">
          <Images size={18} />
          {loading ? "Читаю снимок…" : "Выбрать фотографии"}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={loading}
            onChange={(e) => {
              let files = Array.from(e.currentTarget.files || []);
              e.currentTarget.value = "";
              if (files.length) void run(files);
            }}
          />
        </label>
        <small>
          До 10 фото за раз. Можно снять несколько упаковок с читаемыми
          названиями. Снимки остаются на устройстве.
        </small>
        {code && <small>Штрихкод {code} · может быть общим для серии</small>}
        <div class="search">
          <Search size={18} />
          <input
            aria-label="Название или код"
            placeholder="Название или артикул"
            value={words}
            onInput={(e) => edit(e.currentTarget.value)}
          />
          <button
            onClick={() => {
              const r = recognize(words, all());
              if (code && r.length)
                collect(r.map((items) => ({ key: items[0].id, items, code })));
              else search(words);
            }}
          >
            Найти
          </button>
        </div>
      </div>
      {groups.length > 0 && (
        <>
          <div class="row section">
            <h2>За этот сеанс</h2>
            <button
              class="text"
              onClick={() => {
                previous.clear();
                set([]);
                last.current = [];
              }}
            >
              Очистить
            </button>
          </div>
          <label>
            Цена на полке за штуку, ₽
            <input
              type="number"
              min="0"
              inputMode="decimal"
              value={buy}
              onInput={(e) => price(e.currentTarget.value)}
            />
          </label>
          {groups.map((g) => (
            <div class="box" key={g.key}>
              {g.key === "Похожие фото" && (
                <small>Похожее фото из гаража · проверьте вручную</small>
              )}
              {g.items.slice(0, more === g.key ? 60 : 3).map((c) => {
                const e = estimates.get(c.id);
                const m = market(prices(), c.id, "В упаковке", s.settings.city),
                  p = profit(
                    Math.round(+buy * 100),
                    m.median,
                    s.settings.rate,
                    s.settings.cost,
                    s.settings.goal,
                  );
                return (
                  <button class="result" onClick={() => accept(c, g.code)}>
                    {images[c.id] && (
                      <img
                        class="scan-thumb"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        src={photoUrl(images[c.id])}
                        alt={images[c.id][2] ? "Пример модели" : c.name}
                        onError={(e) => (e.currentTarget.hidden = true)}
                      />
                    )}
                    <b>{c.name}</b>
                    {!!images[c.id]?.[2] && (
                      <small>Фото похожего выпуска</small>
                    )}
                    <small>
                      {c.sku} · {c.year} · {c.color} · {c.kind}
                    </small>
                    <span>
                      {m.median && !m.stale
                        ? "В упаковке · " + rub(m.median)
                        : e
                          ? (e.grade > 1 ? "≈ " : "") +
                            rounded(e.amount) +
                            " · США · " +
                            gradeLabel[e.grade]
                          : "Нет свежей цены"}{" "}
                      {m.reliable && +buy > 0
                        ? " · " +
                          (p.net <= 0
                            ? "Невыгодно"
                            : p.roi >= s.settings.goal
                              ? "Выгодно"
                              : "С осторожностью") +
                          " · " +
                          rub(p.net)
                        : usable(e) && +buy > 0
                          ? " · расчёт по США " +
                            rub(
                              profit(
                                Math.round(+buy * 100),
                                Math.round(usable(e) / 100) * 100,
                                s.settings.rate,
                                s.settings.cost,
                                s.settings.goal,
                              ).net,
                            )
                          : " · Сверить"}
                    </span>
                  </button>
                );
              })}
              {g.items.length > 3 && (
                <button
                  class="text"
                  onClick={() => expand(more === g.key ? "" : g.key)}
                >
                  {more === g.key ? "Свернуть" : "Другие выпуски"}
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}
