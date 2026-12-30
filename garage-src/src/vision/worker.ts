import { candidates, type Reference, type VisualMatch } from "./matches";
import { thumbnails, similarity } from "./quick";

type Frame = { photo: string; references?: Reference[]; live: boolean };
let references: Reference[] = [];
const cache = new Map<string, Uint8ClampedArray[]>();
let deep: Promise<typeof import("./deep")> | undefined;
let unavailable = false;
let analyzing = false;
let result:
  { frame: Uint8ClampedArray; matches: VisualMatch[]; at: number } | undefined;
async function analyze(photo: string) {
  deep ??= import("./deep");
  const { deepSearch } = await deep;
  return deepSearch(photo, references);
}

self.onmessage = async ({ data }: MessageEvent<Frame>) => {
  if (data.references) references = data.references;
  const rows: VisualMatch[] = [];
  let frame: Uint8ClampedArray | undefined;
  try {
    const [query] = await thumbnails(data.photo, ["full"]);
    frame = query;
    for (const ref of references) {
      let samples = cache.get(ref.photo);
      if (!samples) {
        try {
          samples = await thumbnails(ref.photo);
        } catch {
          samples = [];
        }
        cache.set(ref.photo, samples);
      }
      samples.forEach((sample, i) => {
        const score = similarity(query, sample);
        if (score >= (i ? 0.96 : 0.935))
          rows.push({ id: ref.id, score, partial: i !== 0 });
      });
    }
  } catch {
    /* Some older browsers lack offscreen canvas. Use the model instead. */
  }
  if (rows.length) {
    self.postMessage({ matches: candidates(rows) });
    return;
  }
  if (unavailable && data.live) {
    self.postMessage({ matches: [], offline: true });
    return;
  }
  if (data.live && frame) {
    // Keep serving quick frames while weights load. A late match may only be
    // displayed if the user is still pointing at the same scene.
    if (
      result &&
      performance.now() - result.at < 1800 &&
      similarity(result.frame, frame) > 0.84
    ) {
      self.postMessage({ matches: result.matches });
      return;
    }
    if (!analyzing) {
      analyzing = true;
      const snapshot = frame;
      analyze(data.photo)
        .then((matches) => {
          result = { frame: snapshot, matches, at: performance.now() };
        })
        .catch(() => {
          unavailable = true;
          deep = undefined;
        })
        .finally(() => {
          analyzing = false;
        });
    }
    self.postMessage({ matches: [], pending: true });
    return;
  }
  try {
    self.postMessage({ matches: await analyze(data.photo) });
  } catch {
    deep = undefined;
    self.postMessage({
      error:
        "Не удалось загрузить модель. Проверьте подключение и повторите поиск.",
    });
  }
};
