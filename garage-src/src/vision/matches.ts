export type Reference = { id: string; photo: string };
export type VisualMatch = { id: string; score: number; partial?: boolean };
export type Region = "full" | "left" | "right" | "top" | "bottom" | "center";
export type ViewEmbedding = { region: Region; vector: number[] };
export const referenceRegions: Region[] = [
  "full",
  "left",
  "right",
  "top",
  "bottom",
  "center",
];

// RawImage.crop uses inclusive right/bottom coordinates. Keep every crop in bounds.
export function cropBounds(
  region: Region,
  width: number,
  height: number,
): [number, number, number, number] {
  const areas = {
    full: [0, 0, 1, 1],
    left: [0, 0, 0.5, 1],
    right: [0.5, 0, 1, 1],
    top: [0, 0, 1, 0.5],
    bottom: [0, 0.5, 1, 1],
    center: [0.2, 0.2, 0.8, 0.8],
  };
  const [x0, y0, x1, y1] = areas[region];
  const left = Math.min(width - 1, Math.floor(x0 * width));
  const top = Math.min(height - 1, Math.floor(y0 * height));
  return [
    left,
    top,
    Math.max(left, Math.ceil(x1 * width) - 1),
    Math.max(top, Math.ceil(y1 * height) - 1),
  ];
}

export function compareViews(
  query: ViewEmbedding[],
  reference: ViewEmbedding[],
) {
  let best: { score: number; partial?: boolean } = { score: 0 };
  for (const q of query)
    for (const ref of reference) {
      const score = cosine(q.vector, ref.vector);
      const partial = q.region !== "full" || ref.region !== "full";
      if (partial && score < 0.91) continue;
      if (
        score - (partial ? 0.025 : 0) >
        best.score - (best.partial ? 0.025 : 0)
      )
        best = { score, ...(partial ? { partial: true } : {}) };
    }
  return best;
}

export function cosine(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] ** 2;
    bb += b[i] ** 2;
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

// Similarity is a retrieval score, never a probability of identification.
export function candidates(rows: VisualMatch[]) {
  const best = new Map<string, VisualMatch>();
  const rank = (row: VisualMatch) => row.score - (row.partial ? 0.025 : 0);
  for (const row of rows)
    if (
      Number.isFinite(row.score) &&
      row.score >= (row.partial ? 0.91 : 0.88)
    ) {
      const current = best.get(row.id);
      if (!current || rank(row) > rank(current)) best.set(row.id, row);
    }
  return [...best]
    .map(([, row]) => row)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 3);
}
