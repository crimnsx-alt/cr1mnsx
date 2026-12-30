import { defineConfig } from "astro/config";
import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/ocr", { recursive: true });
for (const [source, dest] of [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  [
    "tesseract.js-core/tesseract-core-lstm.wasm.js",
    "tesseract-core-lstm.wasm.js",
  ],
  [
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    "eng.traineddata.gz",
  ],
])
  copyFileSync("node_modules/" + source, "public/ocr/" + dest);
export default defineConfig({
  output: "static",
  site: "https://crimnsx-alt.github.io",
  base: process.env.BASE_PATH || "/cr1mnsx/garage/",
  vite: {
    worker: { format: "es" },
    esbuild: { jsx: "automatic", jsxImportSource: "preact" },
  },
});
