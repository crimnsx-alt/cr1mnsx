// Look for small, dark lettering between two quiet, light margins.
// Keep the original coordinates so each OCR line can be put back on the video.
export type Strip = {
  x: number;
  y: number;
  width: number;
  height: number;
  slope: number;
};
export function strips(data: Uint8ClampedArray, w: number, h: number) {
  const lum = new Uint8Array(w * h);
  for (let i = 0; i < lum.length; i++)
    lum[i] = (data[i * 4] + 2 * data[i * 4 + 1] + data[i * 4 + 2]) >> 2;
  const rows: (Strip & { score: number })[] = [];
  for (const size of [8, 13, 20, 30]) {
    const margin = Math.ceil(size * 0.86);
    for (let y = margin; y < h - margin; y += Math.ceil(size / 4)) {
      let start = 0,
        end = 0,
        strokes = 0,
        black = false;
      const finish = () => {
        if (strokes >= 8 && end - start >= size * 4) {
          const x = Math.max(0, start - size),
            width = Math.min(w, end + size) - x;
          // Fit the baseline on tilted cards.
          let n = 0,
            X = 0,
            Y = 0,
            XX = 0,
            XY = 0;
          for (let a = start; a <= end; a++) {
            const mid = y * w + a;
            const bg = (lum[mid - margin * w] + lum[mid + margin * w]) / 2;
            for (let b = -margin + 1; b < margin; b++) {
              if (lum[mid + b * w] > bg - 42) continue;
              n++;
              X += a;
              Y += b;
              XX += a * a;
              XY += a * b;
            }
          }
          if (n > 0) {
            const slope = Math.max(
              -0.15,
              Math.min(0.15, (n * XY - X * Y) / (n * XX - X * X || 1)),
            );
            rows.push({
              x,
              y: y + Y / n + slope * (x + width / 2 - X / n),
              width,
              height: 2 * margin,
              slope,
              score:
                strokes *
                Math.min(1, (strokes * size) / width) *
                (1 - Math.abs(y / h - 0.5) * 0.6),
            });
          }
        }
        strokes = 0;
        black = false;
      };
      for (let x = 0; x < w; x++) {
        const mid = y * w + x;
        const a = lum[mid - margin * w],
          b = lum[mid + margin * w];
        if (
          a < 125 ||
          b < 125 ||
          Math.abs(a - b) > 48 ||
          x - end > size * 1.6
        ) {
          if (strokes) finish();
          if (a < 125 || b < 125 || Math.abs(a - b) > 48) continue;
        }
        const ink = Math.min(
          lum[mid],
          lum[mid - Math.floor(size / 4) * w],
          lum[mid + Math.floor(size / 4) * w],
        );
        if (ink < (a + b) / 2 - 40) {
          if (!strokes) start = x;
          if (!black) strokes++;
          black = true;
          end = x;
        } else black = false;
      }
      finish();
    }
  }
  rows.sort((a, b) => b.score - a.score);
  const found: Strip[] = [];
  for (const r of rows) {
    if (
      found.some(
        (f) =>
          Math.abs(f.y - r.y) < Math.max(f.height, r.height) * 0.7 &&
          f.x < r.x + r.width &&
          r.x < f.x + f.width,
      )
    )
      continue;
    // Continue along the fitted slope to recover a missing first/last word.
    const edge = (start: number, dir: number) => {
      let last = start;
      for (
        let a = start;
        a >= 0 && a < w && Math.abs(a - last) < r.height * 1.35;
        a += dir
      ) {
        const y = Math.round(r.y + (a - r.x - r.width / 2) * r.slope);
        const margin = Math.floor(r.height * 0.32);
        if (y < margin || y >= h - margin) break;
        const mid = y * w + a;
        const bg = Math.min(lum[mid - margin * w], lum[mid + margin * w]);
        if (bg < 112) break;
        if (lum[mid] < bg - 35) last = a;
      }
      return Math.max(0, Math.min(w, last + dir * 6));
    };
    const x = edge(r.x, -1),
      width = edge(r.x + r.width, 1) - x;
    found.push({
      ...r,
      x,
      width,
      y: r.y + (x + width / 2 - r.x - r.width / 2) * r.slope,
    });
    if (found.length === 6) break;
  }
  return found;
}

export function enlargeLabels(canvas: HTMLCanvasElement) {
  const small = document.createElement("canvas");
  const scale = Math.min(1, 900 / canvas.width, 1450 / canvas.height);
  small.width = Math.round(canvas.width * scale);
  small.height = Math.round(canvas.height * scale);
  const ctx = small.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  const regions = strips(
    ctx.getImageData(0, 0, small.width, small.height).data,
    small.width,
    small.height,
  );
  if (!regions.length) return;
  const sheet = document.createElement("canvas");
  const row = 88;
  sheet.width = 940;
  sheet.height = regions.length * row;
  const g = sheet.getContext("2d")!;
  g.fillStyle = "white";
  g.fillRect(0, 0, sheet.width, sheet.height);
  const scales = regions.map(({ x, y, width, height, slope }, i) => {
    const zoom = Math.min(64 / height, 900 / width, 5);
    g.save();
    g.translate(16 + (width * zoom) / 2, (i + 0.5) * row);
    g.scale(zoom, zoom);
    g.beginPath();
    g.rect(-width / 2, -height / 2, width, height);
    g.clip();
    g.transform(1, -slope, 0, 1, 0, 0);
    g.drawImage(canvas, -x - width / 2, -y, small.width, small.height);
    g.restore();
    return zoom;
  });
  const image = g.getImageData(0, 0, sheet.width, sheet.height);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4)
    d[i] =
      d[i + 1] =
      d[i + 2] =
        ((d[i] + 2 * d[i + 1] + d[i + 2]) / 4 - 140) * 2.1 + 145;
  g.putImageData(image, 0, 0);
  return {
    sheet,
    locate: (x: number, y: number) => {
      const i = Math.min(regions.length - 1, Math.floor(y / row)),
        region = regions[i];
      return {
        x: (region.x + (x - 16) / scales[i]) / small.width,
        y: region.y / small.height,
      };
    },
  };
}
