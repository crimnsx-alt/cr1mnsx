import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentType } from "preact";
import { ChevronRight } from "lucide-preact";
import { market, type Car } from "./domain";
import { rounded } from "./guide";
import { estimates, prices, state } from "./store";
import { gray, paintVideo, side, tracker, type Point } from "./tracking";

export type Target = Point & {
  group: Car[];
  kind: "label" | "visual" | "fragment" | "barcode";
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
  const [selected, select] = useState("");
  const [edition, choose] = useState("");
  const target =
    match.targets.find((t) => t.group[0].id === selected) ?? match.targets[0];
  const index = Math.max(
    0,
    target.group.findIndex((c) => c.id === edition),
  );
  const car = target.group[index];

  const price = priceFor(car, loose);
  const layer = useRef<HTMLDivElement>(null);
  const label =
    target.kind === "fragment"
      ? "По фрагменту"
      : target.kind === "visual"
        ? "По фото"
        : target.kind === "barcode"
          ? "Общий код"
          : target.group.length > 1
            ? "Вариант"
            : "Выпуск";
  useEffect(() => {
    if (paused) return;
    const ctx = surface();
    const points = match.targets.map((t) => tracker(match.pixels, t));
    let lastSeen = performance.now();
    let first = true;
    const card = layer.current!.querySelector<HTMLElement>(".scan-card")!;
    const move = () => {
      if (!layer.current || video.readyState < 2 || !video.clientWidth) return;
      paintVideo(video, ctx);
      const screen = gray(ctx);
      const now = performance.now();
      match.targets.forEach((t, i) => {
        const follow = points[i];
        const point = follow?.(screen, first ? 22 : 10);
        const pin = layer.current?.children[i] as HTMLElement | undefined;
        if (!pin) return;
        if (point) {
          pin.style.left = point.x * 100 + "%";
          pin.style.top = point.y * 100 + "%";
          if (t === target) lastSeen = now;
        }
        pin.hidden = !!follow && !point;
        if (t === target && layer.current) {
          if (point) {
            card.style.setProperty("--x", point.x * 100 + "%");
            card.style.setProperty("--y", point.y * 100 + "%");
            card.style.setProperty(
              "--yaw",
              Math.max(-15, Math.min(15, -7 + (point.x - 0.5) * 46)) + "deg",
            );
            card.style.setProperty(
              "--pitch",
              Math.max(-12, Math.min(12, 8 - (point.y - 0.5) * 32)) + "deg",
            );
            card.style.setProperty("--shine", Math.round(point.x * 100) + "%");
            if (point.y > 0.62 || point.y < 0.46)
              card.classList.toggle("above", point.y > 0.62);
          }
          card.classList.toggle("lost", !!follow && !point);
        }
      });
      first = false;
      if (
        (points[match.targets.indexOf(target)] && now - lastSeen > 1300) ||
        now - match.time > 6500
      )
        clear();
    };
    move();
    const id = setInterval(move, 65);
    return () => clearInterval(id);
  }, [match, paused, target, video]);
  return (
    <div ref={layer} class="scan-targets">
      {match.targets.map((t, i) => (
        <button
          type="button"
          class="scan-pin"
          key={t.group[0].id}
          aria-label={"Выбрать " + t.group[0].name}
          aria-pressed={t === target}
          onClick={() => {
            select(t.group[0].id);
            choose("");
          }}
          style={{ left: t.x * 100 + "%", top: t.y * 100 + "%" }}
        >
          <i class="scan-orbit" aria-hidden="true" />
          <span>{match.targets.length > 1 ? i + 1 : ""}</span>
        </button>
      ))}
      <div
        class={"scan-card" + (target.y > 0.55 ? " above" : "")}
        style={{ "--x": target.x * 100 + "%", "--y": target.y * 100 + "%" }}
      >
        <button class="scan-open" onClick={() => view(car)}>
          <span class="thumb" key={car.id}>
            <Picture c={car} actual />
          </span>
          <span class="scan-details">
            <small>
              {label} · {car.year} {car.sku}
            </small>
            <b>{car.name}</b>
            <span class="scan-price">
              <strong>{price.value}</strong>
              <small>{price.label}</small>
            </span>
          </span>
        </button>
        {target.group.length > 1 && (
          <button
            class="scan-next"
            aria-label="Следующий вариант"
            onClick={() =>
              choose(target.group[(index + 1) % target.group.length].id)
            }
          >
            <ChevronRight size={20} />
            {index + 1}/{target.group.length}
          </button>
        )}
      </div>
    </div>
  );
}
