import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentType } from "preact";
import { ChevronRight, Pin, PinOff } from "lucide-preact";
import { market, type Car } from "./domain";
import { rounded } from "./guide";
import { estimates, prices, state } from "./store";
import {
  gray,
  paintVideo,
  side,
  trackPoint,
  pricePositions,
  type Point,
} from "./tracking";

export type Target = Point & {
  group: Car[];
  kind: "label" | "uncertain" | "visual" | "fragment" | "barcode";
};
export type Detection = { targets: Target[]; pixels: Uint8Array; time: number };

function surface() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  return canvas.getContext("2d", { willReadFrequently: true })!;
}

export function detection(
  canvas: HTMLCanvasElement,
  targets: Target[],
): Detection {
  const ctx = surface();
  ctx.drawImage(canvas, 0, 0, side, side);
  return { targets, pixels: gray(ctx), time: performance.now() };
}

function priceFor(car: Car, loose: boolean) {
  const local = market(
    prices(),
    car.id,
    loose ? "Без упаковки" : "В упаковке",
    state.settings.city,
  );
  if (local.median && !local.stale)
    return {
      value: rounded(local.median),
      label: loose ? "РФ · без упаковки" : "РФ · в упаковке",
    };
  const e = estimates.get(car.id);
  if (!e) return { value: "Нет цены", label: "Нет данных" };
  return {
    value: (e.grade >= 2 ? "≈ " : "") + rounded(e.amount),
    label: "США · в упаковке",
  };
}

export type PhotoComponent = ComponentType<{ c: Car; actual?: boolean }>;

export function CameraResult({
  match,
  video,
  paused,
  clear,
  view,
  Picture,
  loose,
}: {
  match: Detection;
  loose: boolean;
  video: HTMLVideoElement;
  paused: boolean;
  clear: () => void;
  view: (c: Car) => void;
  Picture: PhotoComponent;
}) {
  const [selected, select] = useState(match.targets[0].group[0].id);
  const [pinned, setPinned] = useState("");
  const lock = useRef("");
  const pin = (id: string) => {
    lock.current = id;
    setPinned(id);
  };
  const [edition, choose] = useState("");
  const layer = useRef<HTMLDivElement>(null);
  const makeTrack = (t: Target) => ({
    ...t,
    id: t.group[0].id,
    motion: trackPoint(match.pixels, t, match.time),
  });
  type Track = ReturnType<typeof makeTrack>;
  const [targets, setTargets] = useState(() => match.targets.map(makeTrack));
  const previous = useRef(match);
  const active =
    targets.find((t) => t.id === pinned) ??
    targets.find((t) => t.id === selected) ??
    targets[0];
  const index = Math.max(
    0,
    active.group.findIndex((c) => c.id === edition),
  );
  const car = active.group[index];
  const price = priceFor(car, loose);
  const label =
    active.kind === "fragment"
      ? "Фрагмент"
      : active.kind === "visual"
        ? "По фото"
        : active.kind === "barcode"
          ? "Общий код"
          : active.kind === "uncertain"
            ? "Возможно"
            : active.group.length > 1
              ? "Вариант"
              : "Выпуск";
  const approx = (t: Target, value: string) =>
    (t.kind !== "label" || t.group.length > 1) &&
    /[0-9]/.test(value) &&
    !value.startsWith("≈")
      ? "≈ " + value
      : value;
  useEffect(() => {
    if (previous.current === match) return;
    previous.current = match;
    // OCR may return only a subset. Keep independently tracked neighbours.
    const fresh = match.targets.map(makeTrack);
    for (const t of fresh) {
      const old = targets.find((o) => o.id === t.id);
      if (!old) continue;
      if (t.id === lock.current) t.group = old.group;
      if (old.kind === "label" && t.kind === "uncertain") t.kind = "label";
    }
    const keep = targets.filter(
      (t) =>
        !fresh.some((f) => f.id === t.id) &&
        (t.id === pinned ||
          !fresh.some(
            (f) =>
              Math.hypot(f.x - t.motion.point.x, f.y - t.motion.point.y) <
              0.085,
          )),
    );

    const merged = [...fresh, ...keep];
    const order = (t: Track) =>
      t.id === pinned ? 0 : t.id === active.id ? 1 : 2;
    merged.sort((a, b) => order(a) - order(b));
    if (!merged.some((t) => t.id === selected)) select(merged[0].id);
    setTargets(merged.slice(0, 5));
  }, [match]);
  useEffect(() => {
    const ctx = surface();
    const root = layer.current!;
    const card = root.querySelector<HTMLElement>(".scan-card")!;
    const tags = Array.from(root.querySelectorAll<HTMLElement>(".scan-tag"));
    const pauseAt = performance.now();
    const move = () => {
      if (!video.clientWidth || video.readyState < 2) return;
      const now = performance.now();
      const w = root.clientWidth,
        h = root.clientHeight;
      if (!paused) paintVideo(video, ctx);
      const screen = paused ? null : gray(ctx);
      const alive = targets.filter((t) => {
        if (!screen) return true;
        const visible = t.motion.update(screen, now);
        return visible || t.id === lock.current;
      });
      if (!alive.length) {
        clear();
        return;
      }
      if (alive.length !== targets.length) {
        setTargets(alive);
        return;
      }
      const toolsBottom =
        root
          .parentElement!.querySelector(".scan-tools")!
          .getBoundingClientRect().bottom - root.getBoundingClientRect().top;
      // Leave space for a package at the bottom, including its caption.
      const dockTop =
        root.parentElement!.querySelector<HTMLElement>(".scan-dock")!.offsetTop;
      const activeY = active.motion.point.y * h;
      if (activeY > dockTop - card.offsetHeight - 27)
        card.classList.add("upper");
      else if (activeY < dockTop - card.offsetHeight - 81)
        card.classList.remove("upper");
      const upper = card.classList.contains("upper");
      const top =
        (upper ? card.offsetTop + card.offsetHeight : toolsBottom) + 29;
      const bottom = h - (upper ? dockTop : card.offsetTop) + 28;
      const centers = pricePositions(
        targets.map((t) => t.motion.point),
        w,
        h,
        top,
        bottom,
      );
      targets.forEach((t, i) => {
        const tag = tags[i],
          p = t.motion.point;
        const { x, y } = centers[i];
        const dx = p.x * w - x,
          dy = p.y * h - y;
        tag.style.left = x + "px";
        tag.style.top = y + "px";
        tag.style.setProperty("--distance", Math.hypot(dx, dy) + "px");
        tag.style.setProperty("--direction", Math.atan2(dy, dx) + "rad");
        tag.classList.toggle("lost", t.motion.lost);
        tag.hidden = t.motion.lost && t.id === pinned;
        if (t === active) {
          card.style.setProperty("--yaw", (p.x - 0.5) * 16 + "deg");
          card.style.setProperty("--shine", p.x * 100 + "%");
        }
      });
    };
    move();
    const id = paused ? undefined : setInterval(move, 65);
    return () => {
      clearInterval(id);
      if (paused)
        for (const t of targets) t.motion.seen += performance.now() - pauseAt;
    };
  }, [targets, paused, pinned, active, video]);
  return (
    <div ref={layer} class="scan-targets">
      {targets.map((t) => {
        const item = t === active ? car : t.group[0];
        const cost = priceFor(item, loose);
        return (
          <button
            type="button"
            class="scan-tag"
            key={t.id}
            aria-label={"Выбрать " + item.name + " " + approx(t, cost.value)}
            aria-pressed={t === active}
            onClick={() => {
              select(t.id);
              pin("");
              if (t !== active) choose("");
            }}
          >
            <i aria-hidden="true" />
            <span>{approx(t, cost.value)}</span>
          </button>
        );
      })}
      <div class="scan-card">
        <button class="scan-open" onClick={() => view(car)}>
          <span class="thumb" key={car.id}>
            <Picture c={car} actual />
          </span>
          <span class="scan-details">
            <small>
              {pinned ? "Закреплено" : label} · {car.year} {car.sku}
            </small>
            <b>{car.name}</b>
            <span class="scan-price">
              <strong>{approx(active, price.value)}</strong>
              <small>{price.label}</small>
            </span>
          </span>
        </button>
        {active.group.length > 1 && (
          <button
            class="scan-next"
            aria-label="Следующий вариант"
            onClick={() =>
              choose(active.group[(index + 1) % active.group.length].id)
            }
          >
            <ChevronRight size={20} />
            {index + 1}/{active.group.length}
          </button>
        )}
        <button
          class="scan-lock"
          onPointerDown={(e) =>
            e.currentTarget.setPointerCapture?.(e.pointerId)
          }
          aria-label={pinned ? "Открепить цену" : "Закрепить цену"}
          aria-pressed={!!pinned}
          onClick={() => {
            select(active.id);
            pin(pinned ? "" : active.id);
          }}
        >
          {pinned ? <PinOff size={19} /> : <Pin size={19} />}
        </button>
      </div>
    </div>
  );
}
