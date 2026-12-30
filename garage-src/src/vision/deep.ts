import {
  AutoProcessor,
  CLIPVisionModelWithProjection,
  RawImage,
  env,
} from "@huggingface/transformers";
import {
  candidates,
  compareViews,
  cropBounds,
  referenceRegions,
  type Region,
  type Reference,
  type ViewEmbedding,
} from "./matches";

env.allowLocalModels = false;
env.backends.onnx.wasm!.numThreads = 1;
const modelId = "Xenova/clip-vit-base-patch32";
let ready: Promise<any> | undefined;
const cache = new Map<string, ViewEmbedding[]>();
async function embedding(image: RawImage) {
  ready ??= Promise.all([
    AutoProcessor.from_pretrained(modelId),
    CLIPVisionModelWithProjection.from_pretrained(modelId, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (progress) => {
        if (progress.status === "progress" && progress.file.endsWith(".onnx"))
          self.postMessage({
            status: `Загружаю визуальную модель: ${Math.round(progress.progress)}%`,
          });
      },
    }),
  ]).catch((error) => {
    ready = undefined;
    throw error;
  });
  const [processor, model] = await ready;
  // Square resize keeps the entire selected fragment. CLIP's default center crop
  // would discard the edges of a wide car or of its visible half.
  const inputs = await processor(await image.resize(224, 224));
  const output = await model(inputs);
  const vector = Array.from(output.image_embeds.data, Number);
  for (const tensor of Object.values(inputs) as any[]) tensor.dispose?.();
  for (const tensor of Object.values(output) as any[]) tensor.dispose?.();
  return vector;
}
async function views(photo: string, regions: Region[]) {
  const image = await RawImage.fromURL(photo);
  const result: ViewEmbedding[] = [];
  for (const region of regions) {
    const crop = await image.crop(
      cropBounds(region, image.width, image.height),
    );
    result.push({ region, vector: await embedding(crop.clone()) });
  }
  return result;
}
export async function deepSearch(photo: string, references: Reference[]) {
  const query = await views(photo, ["full"]);
  const rows = [];
  // Check whole photos first, then compute the more expensive crops only on a miss.
  for (const ref of references) {
    try {
      let stored = cache.get(ref.photo);
      if (!stored) {
        stored = await views(ref.photo, ["full"]);
        cache.set(ref.photo, stored);
      }
      rows.push({ id: ref.id, ...compareViews(query, stored) });
    } catch {
      /* skip unreadable references */
    }
  }
  const initial = candidates(rows);
  if (initial[0]?.score >= 0.94) return initial;
  query.push(...(await views(photo, ["center"])));
  for (const ref of references) {
    const stored = cache.get(ref.photo);
    if (!stored) continue;
    try {
      if (stored.length === 1)
        stored.push(...(await views(ref.photo, referenceRegions.slice(1))));
      rows.push({ id: ref.id, ...compareViews(query, stored) });
    } catch {
      /* skip damaged crops */
    }
  }
  return candidates(rows);
}
