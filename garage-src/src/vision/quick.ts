import { cropBounds, referenceRegions, type Region } from "./matches.ts";

// A small colour grid preserves the layout of the details. Reject featureless
// regions (sky, a plain table) and require both contrast and colour agreement.
export function similarity(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let totalA = 0,
    totalB = 0,
    aa = 0,
    bb = 0,
    ab = 0,
    error = 0;
  const n = a.length / 4;
  for (let i = 0; i < a.length; i += 4) {
    const x = (a[i] + 2 * a[i + 1] + a[i + 2]) / 4;
    const y = (b[i] + 2 * b[i + 1] + b[i + 2]) / 4;
    totalA += x;
    totalB += y;
    aa += x * x;
    bb += y * y;
    ab += x * y;
    error +=
      Math.abs(a[i] - b[i]) +
      Math.abs(a[i + 1] - b[i + 1]) +
      Math.abs(a[i + 2] - b[i + 2]);
  }
  aa -= (totalA * totalA) / n;
  bb -= (totalB * totalB) / n;
  if (Math.min(aa, bb) < n * 225 || error > n * 3 * 28) return 0;
  return (ab - (totalA * totalB) / n) / Math.sqrt(aa * bb);
}

export async function thumbnails(
  photo: string,
  regions: Region[] = referenceRegions,
) {
  const blob = await (await fetch(photo)).blob();
  const image = await createImageBitmap(blob);
  try {
    const ctx = new OffscreenCanvas(20, 20).getContext("2d", {
      willReadFrequently: true,
    })!;
    ctx.imageSmoothingQuality = "high";
    return regions.map((region) => {
      const [x, y, r, b] = cropBounds(region, image.width, image.height);
      ctx.drawImage(image, x, y, r - x + 1, b - y + 1, 0, 0, 20, 20);
      return ctx.getImageData(0, 0, 20, 20).data;
    });
  } finally {
    image.close();
  }
}
