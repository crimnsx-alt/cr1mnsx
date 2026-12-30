import {
  CameraResult,
  detection,
  type Detection,
  type Target,
  type PhotoComponent,
} from "./camera-result";
import { enlargeLabels } from "./label-strips";
import { paintVideo, visibleRect } from "./tracking";

import { estimates, images } from "./store";
import { rounded, gradeLabel, usable, photoUrl } from "./guide";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Camera,
  Package,
  CarFront,
  History,
  Images,
  ScanLine,
  ChevronLeft,
  Pause,
  Play,
  Zap,
  ZapOff,
  X,
  Search,
} from "lucide-preact";
import { state as s, save, all, find, prices } from "./store";
import { norm, market, rub, profit, type Car } from "./domain";
import { recognize, signature, distance } from "./recognize";
import type { Worker as OCRWorker } from "tesseract.js";
import type { VisualMatch } from "./vision/matches";
let worker: Promise<OCRWorker> | undefined;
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
type Result = { key: string; items: Car[]; code?: string; partial?: boolean };
function frame(
  img: HTMLVideoElement | HTMLImageElement,
  live = false,
  photo = false,
) {
  const { width: w, height: h } =
    img instanceof HTMLVideoElement
      ? visibleRect(
          img.videoWidth,
          img.videoHeight,
          img.clientWidth / img.clientHeight,
        )
      : { width: img.naturalWidth, height: img.naturalHeight };
  if (!w || !h) throw Error("Камера ещё не готова");
  const canvas = document.createElement("canvas"),
    scale = Math.min(
      1.6,
      (live ? (photo ? 512 : 1560) : 1900) / Math.max(w, h),
    );
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  if (img instanceof HTMLVideoElement) paintVideo(img, ctx);
  else ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}
// A single dark label on a grey or patterned package can disappear in sparse-text mode.
// Isolate the middle band and boost ink contrast before retrying.
function labelBand(canvas: HTMLCanvasElement) {
  const top = Math.round(canvas.height * 0.3);
  const height = canvas.height - 2 * top;
  const band = document.createElement("canvas");
  band.width = Math.min(680, canvas.width);
  band.height = Math.round((height * band.width) / canvas.width);
  const ctx = band.getContext("2d")!;
  ctx.drawImage(
    canvas,
    0,
    top,
    canvas.width,
    height,
    0,
    0,
    band.width,
    band.height,
  );
  const pixels = ctx.getImageData(0, 0, band.width, band.height);
  const bytes = pixels.data;
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    bytes[i] = (bytes[i] + 2 * bytes[i + 1] + bytes[i + 2]) / 4;
    sum += bytes[i];
  }
  const mean = sum / (bytes.length / 4);
  for (let i = 0; i < bytes.length; i += 4) {
    const ink = mean > 128 ? mean - bytes[i] : bytes[i] - mean;
    bytes[i] = bytes[i + 1] = bytes[i + 2] = 255 - (ink - 24) * 4;
  }
  ctx.putImageData(pixels, 0, 0);
  return { band, top, height };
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
  Picture,
  view,
  search,
  back,
}: {
  Picture: PhotoComponent;
  view: (c: Car) => void;
  search: (q: string) => void;
  back: () => void;
}) {
  const db = useMemo(() => all(), [s.custom]);
  const passes = useRef(0);
  const video = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream>(),
    running = useRef(false),
    ended = useRef(false),
    generation = useRef(0),
    last = useRef<number[]>([]),
    lastRead = useRef(0),
    challenger = useRef(""),
    visualWorker = useRef<globalThis.Worker>(),
    cancelVisual = useRef<() => void>(),
    modeRef = useRef("package"),
    autoRef = useRef(false),
    starting = useRef(false);
  const [mode, setMode] = useState("package"),
    [opening, setOpening] = useState(false),
    [torch, setTorch] = useState(false),
    [hasTorch, setHasTorch] = useState(false);
  const [match, mark] = useState<Detection>();
  const hasPhotos = s.items.some((i) => i.pic && find(i.car));
  const [frozen, freeze] = useState(false);
  function pause() {
    const v = video.current;
    if (!v || !stream.current) return;
    if (frozen) {
      last.current = [];
      v.play()
        .then(() => {
          if (stream.current) {
            freeze(false);
            autoRef.current = true;
            toggle(true);
          }
        })
        .catch(() => say("Не удалось продолжить. Откройте камеру заново."));
    } else {
      autoRef.current = false;
      toggle(false);
      generation.current++;
      if (cancelVisual.current) {
        cancelVisual.current();
        visualWorker.current?.terminate();
        visualWorker.current = undefined;
      }
      v.pause();
      freeze(true);
      say("Кадр остановлен. Нажмите на карточку, чтобы открыть выпуск.");
    }
  }
  const [live, setLive] = useState(false),
    [auto, toggle] = useState(false),
    [loading, load] = useState(false),
    [msg, say] = useState(
      "Наведите камеру на название или артикул на обороте упаковки.",
    ),
    [groups, set] = useState<Result[]>([...previous.values()].reverse()),
    [words, edit] = useState(""),
    [code, barcode] = useState(""),
    [buy, price] = useState(""),
    [more, expand] = useState("");
  function stop() {
    passes.current = 0;
    challenger.current = "";
    generation.current++;
    cancelVisual.current?.();
    visualWorker.current?.terminate();
    visualWorker.current = undefined;
    mark(undefined);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = undefined;
    if (video.current) video.current.srcObject = null;
    freeze(false);
    setLive(false);
    toggle(false);
    autoRef.current = false;
    setTorch(false);
    setHasTorch(false);
    last.current = [];
  }
  useEffect(() => {
    void ocr().catch(() => {});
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
    if (starting.current || stream.current) return;
    if (!window.isSecureContext) {
      say(
        "Камере нужен HTTPS. На телефоне откройте опубликованный сайт по HTTPS или выберите фотографию.",
      );
      return;
    }
    if (!visual) void ocr().catch(() => {});
    starting.current = true;
    setOpening(true);
    const session = generation.current;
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
      if (ended.current || session !== generation.current) {
        camera.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = camera;
      video.current!.srcObject = camera;
      setLive(true);
      await video.current!.play();
      if (ended.current || session !== generation.current) return;
      toggle(true);
      autoRef.current = true;
      const track = camera.getVideoTracks()[0];
      const caps = track.getCapabilities?.() as MediaTrackCapabilities & {
        torch?: boolean;
      };
      setHasTorch(!!caps?.torch);
      track.onended = () => {
        if (stream.current === camera) {
          stop();
          say("Камера отключилась. Включите её снова.");
        }
      };
      say(prompt);
    } catch (error) {
      stop();
      say(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Разрешите доступ к камере в настройках браузера или выберите фотографию."
          : "Нет доступа к камере. Разрешите доступ в Safari или выберите снимок из галереи.",
      );
    } finally {
      starting.current = false;
      setOpening(false);
    }
  }
  async function light() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ torch: !torch } as MediaTrackConstraintSet],
      });
      setTorch(!torch);
    } catch {
      say("Браузер не смог включить подсветку.");
    }
  }
  function switchMode(value: string) {
    if (value === modeRef.current || opening) return;
    if (frozen) pause();
    if (live && !frozen) {
      autoRef.current = true;
      toggle(true);
    }
    barcode("");
    edit("");
    passes.current = 0;
    challenger.current = "";
    generation.current++;
    cancelVisual.current?.();
    visualWorker.current?.terminate();
    visualWorker.current = undefined;
    modeRef.current = value;
    setMode(value);
    mark(undefined);
    last.current = [];
    lastRead.current = 0;
    say(
      value === "package"
        ? "Наведите камеру на название или артикул на упаковке."
        : hasPhotos
          ? "Поместите машинку в центр кадра. Сравню её с вашими фото из гаража."
          : "Пока нет фото в гараже, покажите название на днище или упаковке.",
    );
  }
  async function readVisual(
    canvas: HTMLCanvasElement,
    scan: number,
    loop: boolean,
    continuous: boolean,
  ) {
    const references = s.items
      .filter((i) => i.pic && find(i.car))
      .map((i) => ({ id: i.car, photo: i.pic! }));
    if (!references.length) {
      say(
        "Для машинки без упаковки сначала сохраните модель в «Мой гараж» и добавьте её фото. Лучше сделать снимок сбоку на однотонном фоне.",
      );
      toggle(false);
      autoRef.current = false;
      return;
    }
    const fresh = !visualWorker.current;
    let pending = false,
      offline = false;
    visualWorker.current ??= new Worker(
      new URL("./vision/worker.ts", import.meta.url),
      { type: "module" },
    );
    const w = visualWorker.current;
    const matches = await new Promise<VisualMatch[]>((resolve, reject) => {
      const finish = (matches: VisualMatch[], error?: Error) => {
        clearTimeout(timeout);
        w.onmessage = null;
        w.onerror = null;
        cancelVisual.current = undefined;
        if (error) {
          w.terminate();
          visualWorker.current = undefined;
          reject(error);
        } else resolve(matches);
      };
      const timeout = setTimeout(
        () =>
          finish(
            [],
            Error(
              "Загрузка или сравнение заняли слишком много времени. Проверьте интернет или попробуйте меньше фото в гараже.",
            ),
          ),
        180000,
      );
      cancelVisual.current = () => finish([]);
      w.onmessage = ({ data }) => {
        if (scan !== generation.current || ended.current) {
          finish([]);
          return;
        }
        if (data.status) say(data.status);
        if (data.error) finish([], Error(data.error));
        if (data.matches) {
          pending = !!data.pending;
          offline = !!data.offline;
          finish(data.matches);
        }
      };
      w.onerror = () =>
        finish(
          [],
          Error(
            "Визуальное сравнение недоступно в этом браузере. Попробуйте режим упаковки.",
          ),
        );
      w.postMessage({
        photo: canvas.toDataURL("image/jpeg", 0.85),
        live: continuous,
        references: fresh ? references : undefined,
      });
    });
    cancelVisual.current = undefined;
    if (scan !== generation.current || ended.current) return;
    if (pending || offline) {
      say(
        offline
          ? "Быстрый поиск по фото работает. Для уточнения нужна сеть."
          : "Сравниваю с фото из гаража…",
      );
      return;
    }
    const items = matches.map((m) => find(m.id)).filter(Boolean) as Car[];
    const partial = matches.some((m) => m.partial);

    if (loop && items.length)
      mark(
        detection(canvas, [
          {
            group: items,
            x: 0.5,
            y: 0.5,
            kind: matches[0].partial ? "fragment" : "visual",
          },
        ]),
      );
    if (items.length) collect([{ key: "Визуально похожие", items, partial }]);
    say(
      items.length && partial
        ? "Есть сходство по фрагменту фото. Сверьте предложенные модели: по половине кузова точный выпуск может быть неразличим."
        : items.length
          ? "Визуально похожие модели из гаража. Сверьте кузов и окраску: это предположение, а не точное определение выпуска."
          : "Уверенного сходства с личными фото нет. Измените ракурс или добавьте фото этой модели в гараж.",
    );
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
  async function read(
    canvas: HTMLCanvasElement,
    loop = false,
    overlay = false,
  ) {
    const scan = generation.current;
    const sig = signature(canvas);
    if (
      loop &&
      last.current.length &&
      distance(last.current, sig) < 8 &&
      Date.now() - lastRead.current < (match ? 1600 : 350)
    )
      return;
    last.current = sig;
    lastRead.current = Date.now();
    if (modeRef.current === "car" && hasPhotos) {
      await readVisual(canvas, scan, loop || overlay, loop);
      return;
    }
    if (!match) say("Читаю надписи…");
    const getBar = async () => {
      const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
      let bar = "";
      try {
        bar = new BrowserMultiFormatOneDReader()
          .decodeFromCanvas(canvas)
          .getText();
      } catch {}
      return bar;
    };
    const reader = await ocr();
    if (ended.current || scan !== generation.current) return;
    const output = { text: true, blocks: true };

    const analyze = async (
      source: HTMLCanvasElement,
      locate: (x: number, y: number) => { x: number; y: number },
      dense = false,
    ) => {
      const options = {
        rectangle: {
          left: 0,
          top: 0,
          width: source.width,
          height: source.height,
        },
        tessedit_pageseg_mode: dense ? "6" : "11",
      };
      const { data } = await reader.recognize(source, options, output);
      return { data, hits: recognize(data.text, db), locate };
    };
    const full = () =>
      analyze(canvas, (x, y) => ({
        x: x / canvas.width,
        y: y / canvas.height,
      }));
    const focused = () => {
      const { band, top, height } = labelBand(canvas);
      return analyze(
        band,
        (x, y) => ({
          x: x / band.width,
          y: (top + (height * y) / band.height) / canvas.height,
        }),
        true,
      );
    };
    const detail = () => {
      const labels = enlargeLabels(canvas);
      if (labels) return analyze(labels.sheet, labels.locate, true);
    };
    // Alternate regions even on hits, otherwise one central label hides its neighbours.
    const phase = passes.current++ % 3;
    const steps = loop
      ? phase === 0
        ? [focused, detail]
        : phase === 1
          ? [detail, full]
          : [full, focused]
      : [full, detail, focused];
    let readout: Awaited<ReturnType<typeof analyze>> | undefined;
    for (const step of steps) {
      const current = await step();
      if (ended.current || scan !== generation.current) return;
      if (!current) continue;
      if (!readout || current.hits.length || !readout.data.text.trim())
        readout = current;
      if (current.hits.length) break;
    }
    const { data, hits, locate } = readout!;
    // Do not replace a tracked card on a single contradictory OCR reading.
    const current = match?.targets[0]?.group[0]?.id;
    const candidate = hits[0]?.[0]?.id;
    if (
      loop &&
      current &&
      candidate &&
      hits.length === 1 &&
      !match?.targets.some((t) => t.group[0].id === candidate) &&
      candidate !== current &&
      candidate !== challenger.current
    ) {
      challenger.current = candidate;
      last.current = [];
      return;
    }
    challenger.current = "";
    const bar = loop && (hits.length || phase !== 2) ? "" : await getBar();
    if (ended.current || scan !== generation.current) return;
    barcode(bar);
    const text = data.text.trim();
    if (!loop || hits.length || (!match && text))
      edit(text.replace(/\s+/g, " ").slice(0, 300));
    const results = hits.map((items) => ({
      items,
      key: items[0].id,
      code: bar,
    }));
    const remembered = (s.codes[bar] || []).map(find).filter(Boolean) as Car[];
    if (loop || overlay) {
      const locations: Target[] = [];
      const candidates = results.flatMap((result) => result.items);
      const byId = new Map(
        results.flatMap((result) =>
          result.items.map((c) => [c.id, result.items] as const),
        ),
      );
      const seen = new Set<string>();
      for (const block of data.blocks ?? [])
        for (const para of block.paragraphs)
          for (const line of para.lines) {
            if (!candidates.length || locations.length >= 5) continue;
            const lineHits = recognize(line.text, candidates);
            for (const [first] of lineHits) {
              const group = byId.get(first.id);
              if (
                !group?.length ||
                seen.has(group[0].id) ||
                locations.length >= 5
              )
                continue;
              const word = line.words?.find(
                (w) => first.sku && norm(w.text) === norm(first.sku),
              );
              const box = word?.bbox ?? line.bbox;
              seen.add(group[0].id);
              locations.push({
                group,
                ...locate((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2),
                kind:
                  word || norm(line.text) === norm(first.name)
                    ? "label"
                    : "uncertain",
              });
            }
          }
      if (!locations.length && (results.length || remembered.length))
        locations.push({
          group: results[0]?.items ?? remembered,
          x: 0.5,
          y: 0.5,
          kind: results.length ? "uncertain" : "barcode",
        });
      locations.sort(
        (a, b) =>
          results.findIndex((r) => r.items === a.group) -
          results.findIndex((r) => r.items === b.group),
      );
      if (locations.length) mark(detection(canvas, locations));
    }
    if (remembered.length)
      results.push({ key: bar, items: remembered, code: bar });
    if (ended.current || scan !== generation.current) return;
    if (results.length) collect(results);
    say(
      results.length
        ? "Возможные совпадения. Сверьте цвет, год и артикул."
        : bar
          ? "Код найден. Уточните модель по названию."
          : "Модель не определена. Снимите надпись крупнее или найдите вручную.",
    );
  }
  async function run(files?: File[], loop = false) {
    if (running.current || ended.current || (loop && !autoRef.current)) return;
    const scan = generation.current;
    if (
      !files &&
      (!video.current ||
        video.current.readyState < 2 ||
        !video.current.clientWidth)
    )
      return;
    running.current = true;
    load(true);
    try {
      if (files) {
        mark(undefined);
        for (const f of files.slice(0, 10)) {
          if (ended.current || scan !== generation.current) break;
          const canvas = await fromFile(f);
          if (ended.current || scan !== generation.current) break;
          await read(canvas);
        }
      } else await read(frame(video.current!, loop, visual), loop, live);
    } catch (error) {
      if (ended.current || scan !== generation.current) return;
      last.current = [];
      say(
        modeRef.current === "car" && error instanceof Error
          ? error.message
          : "Не удалось обработать кадр. Проверьте подключение при первой загрузке или используйте поиск.",
      );
      toggle(false);
      autoRef.current = false;
    } finally {
      running.current = false;
      load(false);
    }
  }
  useEffect(() => {
    if (!live || !auto) return;
    void run(undefined, true);
    const id = setInterval(() => run(undefined, true), visual ? 260 : 380);
    return () => clearInterval(id);
  }, [auto, live, mode, match?.targets[0]?.group[0]?.id]);
  const visual = mode === "car" && hasPhotos;
  const prompt = visual
    ? "Поместите машинку в рамку"
    : mode === "car"
      ? "Нет фото в гараже. Покажите надпись на днище"
      : "Наведите на название или артикул";
  const modes = (
    <div class="scan-modes" role="group" aria-label="Способ распознавания">
      <button
        aria-pressed={mode === "package"}
        disabled={opening}
        onClick={() => switchMode("package")}
      >
        <Package size={17} />
        Упаковка
      </button>
      <button
        aria-pressed={mode === "car"}
        disabled={opening}
        onClick={() => switchMode("car")}
      >
        <CarFront size={18} />
        Без упаковки
      </button>
    </div>
  );
  const resume = () => {
    if (frozen || auto) pause();
    else {
      autoRef.current = true;
      toggle(true);
      last.current = [];
    }
  };
  return (
    <section class="scanner">
      {!live && (
        <div class="row heading">
          <button class="icon" aria-label="Назад" onClick={back}>
            <ChevronLeft />
          </button>
          <h1>Сканер</h1>
          {!!groups.length && (
            <button
              class="scan-recent"
              onClick={() =>
                document.getElementById("scan-history")?.scrollIntoView()
              }
            >
              <History size={17} />
              {groups.length}
            </button>
          )}
        </div>
      )}
      <div class={"camera " + (live ? "live" : "standby")}>
        <video ref={video} playsInline muted autoPlay disablePictureInPicture />
        {live ? (
          <>
            <div class="scan-tools">
              <button aria-label="Выключить камеру" onClick={stop}>
                <X size={21} />
              </button>
              <span class="scan-live-status" role="status">
                <i />
                {opening
                  ? "Открываю…"
                  : frozen
                    ? "Пауза"
                    : !auto
                      ? "Остановлено"
                      : match
                        ? "Есть совпадение"
                        : "Ищу модель"}
              </span>
              {hasTorch ? (
                <button
                  aria-pressed={torch}
                  aria-label={
                    torch ? "Выключить подсветку" : "Включить подсветку"
                  }
                  onClick={light}
                >
                  {torch ? <ZapOff size={19} /> : <Zap size={19} />}
                </button>
              ) : (
                <span />
              )}
            </div>
            {match && video.current ? (
              <CameraResult
                loose={mode === "car"}
                match={match}
                video={video.current}
                paused={frozen}
                clear={() => {
                  mark(undefined);
                  say(prompt);
                }}
                view={view}
                Picture={Picture}
              />
            ) : (
              <>
                <div
                  class={
                    "aim " + (visual ? "wide " : "") + (auto ? "active" : "")
                  }
                  aria-hidden="true"
                >
                  <div class="scan-volume">
                    <div class="scan-plane" />
                    <div class="scan-plane rear" />
                    <div class="scan-sweep" />
                    <i />
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
                <span class="scan-hint">
                  {frozen
                    ? "Кадр остановлен"
                    : !auto && !opening
                      ? msg
                      : visual && msg.includes("Загружаю")
                        ? msg
                        : prompt}
                </span>
              </>
            )}
            <div class="scan-dock">
              {modes}
              <div class="scan-actions">
                <button
                  onClick={() => run()}
                  disabled={opening || loading}
                  aria-label="Проверить кадр"
                >
                  <ScanLine size={23} />
                  Кадр
                </button>
                <button
                  class="scan-pause"
                  disabled={opening}
                  aria-label={
                    frozen || !auto
                      ? "Продолжить сканирование"
                      : "Остановить кадр"
                  }
                  onClick={resume}
                >
                  {frozen || !auto ? (
                    <Play size={24} fill="currentColor" />
                  ) : (
                    <Pause size={23} fill="currentColor" />
                  )}
                </button>
                <button
                  onClick={() => {
                    stop();
                    requestAnimationFrame(() =>
                      document.getElementById("scan-history")?.scrollIntoView(),
                    );
                  }}
                  aria-label="Результаты за сеанс"
                >
                  <History size={23} />
                  Найдено · {groups.length}
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div class="scan-art" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <span />
            </div>
            <div class="scan-intro">
              {modes}
              <button
                class="primary"
                disabled={opening || loading}
                onClick={start}
              >
                <Camera size={19} />
                {opening ? "Открываю камеру…" : "Включить камеру"}
              </button>
            </div>
          </>
        )}
      </div>
      {!live && (
        <>
          <div class="scan-import">
            <p role="status">{msg}</p>
            <label class="soft file">
              <Images size={18} />
              {loading && !live ? "Читаю снимок…" : "Выбрать фотографии"}
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={loading}
                onChange={(e) => {
                  let files = Array.from(e.currentTarget.files || []);
                  e.currentTarget.value = "";
                  if (files.length) {
                    if (live) stop();
                    void run(files);
                  }
                }}
              />
            </label>
            <small>
              {mode === "package"
                ? "До 10 фото за раз. Можно снять несколько упаковок с читаемыми названиями."
                : hasPhotos
                  ? "Сначала проверяем сходство с вашими фото. Для сложных кадров загрузится модель распознавания."
                  : "Для поиска по кузову добавьте фотографию машинки в «Мой гараж»."}{" "}
              Снимки остаются на устройстве.
            </small>
            {code && (
              <small>Штрихкод {code} · может быть общим для серии</small>
            )}
            <div class="search">
              <Search size={18} />
              <input
                aria-label="Название или код"
                placeholder="Часть названия или артикул"
                onKeyDown={(e) => {
                  if (e.key === "Enter")
                    e.currentTarget.parentElement
                      ?.querySelector("button")
                      ?.click();
                }}
                value={words}
                onFocus={() => {
                  if (live && auto) pause();
                }}
                onInput={(e) => edit(e.currentTarget.value)}
              />
              <button
                onClick={() => {
                  const r = recognize(words, db);
                  if (r.length) {
                    collect(
                      r.map((items) => ({ key: items[0].id, items, code })),
                    );
                    requestAnimationFrame(() =>
                      document.getElementById("scan-history")?.scrollIntoView(),
                    );
                  } else search(words);
                }}
              >
                Найти
              </button>
            </div>
          </div>
          <div id="scan-history" />
          {groups.length > 0 && (
            <>
              <div class="row section">
                <h2>За этот сеанс</h2>
                <button
                  class="text"
                  onClick={() => {
                    mark(undefined);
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
                  {g.key === "Визуально похожие" && (
                    <small>
                      {g.partial
                        ? "Сходство по фрагменту фото · проверьте варианты"
                        : "Сходство с личным фото · проверьте модель и выпуск вручную"}
                    </small>
                  )}
                  {g.items.slice(0, more === g.key ? 60 : 3).map((c) => {
                    const e = estimates.get(c.id);
                    const m = market(
                        prices(),
                        c.id,
                        "В упаковке",
                        s.settings.city,
                      ),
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
      )}
    </section>
  );
}
