export type Point = { x: number; y: number };
export const side = 144;

// The preview uses object-fit: cover. OCR and tracking must see the same crop.
export function visibleRect(w: number, h: number, aspect: number) {
  const width = Math.min(w, h * aspect);
  const height = Math.min(h, w / aspect);
  return { x: (w - width) / 2, y: (h - height) / 2, width, height };
}

export function paintVideo(
  video: HTMLVideoElement,
  ctx: CanvasRenderingContext2D,
) {
  const { x, y, width, height } = visibleRect(
    video.videoWidth,
    video.videoHeight,
    video.clientWidth / video.clientHeight,
  );
  ctx.drawImage(
    video,
    x,
    y,
    width,
    height,
    0,
    0,
    ctx.canvas.width,
    ctx.canvas.height,
  );
}

export function gray(ctx: CanvasRenderingContext2D) {
  const data = ctx.getImageData(0, 0, side, side).data;
  const pixels = new Uint8Array(side * side);
  for (let i = 0; i < pixels.length; i++) {
    const k = i * 4;
    pixels[i] = (data[k] + 2 * data[k + 1] + data[k + 2]) >> 2;
  }
  return pixels;
}

// Follow the original label between reads. Never learn from a drifting match.
export function tracker(source: Uint8Array, point: Point) {
  const radius = 10;
  const pixel = (v: number) =>
    Math.min(side - radius - 1, Math.max(radius, Math.round(v * side)));
  const x = pixel(point.x),
    y = pixel(point.y);
  const offsets: number[] = [];
  for (let dy = -radius; dy <= radius; dy += 2)
    for (let dx = -radius; dx <= radius; dx += 2) offsets.push(dy * side + dx);
  const patch = offsets.map((o) => source[y * side + x + o]);
  const count = patch.length;
  const mean = patch.reduce((sum, n) => sum + n, 0) / count;
  const centered = patch.map((v) => v - mean);
  const energy = centered.reduce((sum, n) => sum + n * n, 0);
  if (energy < count * 64) return;
  let px = x,
    py = y;
  return (frame: Uint8Array, search = 10): Point | undefined => {
    let best = 0.65,
      bx = px,
      by = py;
    for (
      let cy = Math.max(radius, py - search);
      cy <= Math.min(side - radius - 1, py + search);
      cy++
    ) {
      for (
        let cx = Math.max(radius, px - search);
        cx <= Math.min(side - radius - 1, px + search);
        cx++
      ) {
        let total = 0,
          squares = 0,
          dot = 0;
        const origin = cy * side + cx;
        for (let i = 0; i < count; i++) {
          const n = frame[origin + offsets[i]];
          total += n;
          squares += n * n;
          dot += n * centered[i];
        }
        const variance = squares - (total * total) / count;
        if (variance < count * 25) continue;
        const score =
          dot / Math.sqrt(energy * variance) -
          0.001 * (Math.abs(cx - px) + Math.abs(cy - py));
        if (score > best) {
          best = score;
          bx = cx;
          by = cy;
        }
      }
    }
    if (best <= 0.65) return;
    px = bx;
    py = by;
    return { x: point.x + (px - x) / side, y: point.y + (py - y) / side };
  };
}

// A brief glare or a missed OCR pass must not remove a price from a stationary car.
export const holdMs = 2800;
export function trackPoint(source: Uint8Array, origin: Point, now: number) {
  const follow = tracker(source, origin);
  let first = true;
  const track = {
    point: origin,
    seen: now,
    lost: false,
    update(frame: Uint8Array, time: number) {
      const next = follow?.(frame, first ? 22 : 10);
      first = false;
      if (next && next.x >= 0 && next.x <= 1 && next.y >= 0 && next.y <= 1) {
        track.point = next;
        track.seen = time;
      }
      track.lost = time - track.seen > 500;
      return time - track.seen <= holdMs;
    },
  };
  return track;
}

export function pricePositions(
  points: Point[],
  width: number,
  height: number,
  top: number,
  bottom: number,
) {
  const boxes: Point[] = [];
  for (const p of points) {
    const x = Math.min(width - 62, Math.max(62, p.x * width));
    const y = p.y * height;
    let best = { x, y: top },
      cost = Infinity;
    for (const dy of [-40, 40, -90, 90, -140, 140]) {
      for (const dx of [0, 114, -114]) {
        const v = {
          x: Math.min(width - 62, Math.max(62, x + dx)),
          y: Math.max(top, Math.min(height - bottom, y + dy)),
        };
        const overlap = boxes.filter(
          (b) => Math.abs(b.x - v.x) < 114 && Math.abs(b.y - v.y) < 47,
        ).length;
        const d =
          overlap * 10000 +
          Math.abs(v.y - y - dy) +
          Math.abs(dy) +
          Math.abs(dx);
        if (d < cost) {
          best = v;
          cost = d;
        }
      }
    }
    boxes.push(best);
  }
  return boxes;
}
