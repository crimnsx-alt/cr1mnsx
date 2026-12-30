import fs from "node:fs";
import { createHash } from "node:crypto";
import sharp from "sharp";
for (const [size, name] of [
  [512, "icon"],
  [192, "small"],
  [180, "apple"],
]) {
  const svg =
    '<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" fill="#df2c21"/><g transform="translate(184 134) skewX(-24)" fill="white"><path d="M0 0h32v244H0zM58 0h56v244H58zM140 0h92v244h-92z"/></g></svg>';
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png()
    .toFile("dist/" + name + ".png");
}
fs.writeFileSync("dist/.nojekyll", "");
const legal = [
  "preact",
  "@huggingface/transformers",
  "tesseract.js",
  "tesseract.js-core",
  "@zxing/browser",
  "@zxing/library",
  "fflate",
  "lucide-preact",
  "@fontsource-variable/manrope",
  "@fontsource-variable/oswald",
  "@fontsource-variable/archivo",
].map((name) => {
  const dir = "node_modules/" + name + "/";
  return (
    name +
    "\n" +
    fs.readFileSync(
      dir + fs.readdirSync(dir).find((f) => /^license/i.test(f)),
      "utf8",
    )
  );
});
fs.writeFileSync(
  "dist/THIRD_PARTY.txt",
  legal.join("\n\n") +
    "\n\nONNX Runtime\n" +
    fs.readFileSync("scripts/licenses/onnxruntime.txt", "utf8") +
    "\n\nidb-keyval © Jake Archibald · Apache-2.0\nTesseract eng.traineddata · Apache-2.0\n",
);
const files = fs
  .readdirSync("dist", { recursive: true })
  .filter(
    (x) =>
      fs.statSync("dist/" + x).isFile() &&
      !["prices.json", "sw.js", ".nojekyll"].includes(x),
  )
  .map((x) => "./" + x.replaceAll("\\", "/"));
const hash = createHash("sha256");
for (const x of files.sort().filter((x) => x !== "./guide.gz"))
  hash.update(x).update(fs.readFileSync("dist/" + x));
const sw = fs
  .readFileSync("scripts/worker.js", "utf8")
  .replace("VERSION_ID", hash.digest("hex").slice(0, 14))
  .replace("ASSET_LIST", JSON.stringify(files));
fs.writeFileSync("dist/sw.js", sw);
