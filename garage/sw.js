const cacheName = "hw-garage-982e50a04689f9",
  assets = ["./THIRD_PARTY.txt","./_astro/archivo-extra-wght-normal.CocPwZJt.woff2","./_astro/archivo-latin-ext-wght-normal.Ctz4VS1N.woff2","./_astro/archivo-latin-wght-normal.D7X7RNDt.woff2","./_astro/archivo-vietnamese-wght-normal.CAh1r1LY.woff2","./_astro/banner.D1kIbcFp.webp","./_astro/deep-r6tCOyc0.js","./_astro/esm.C3ZHz8rp.js","./_astro/index.CCmT56nM.css","./_astro/index.CGJhmVNg.js","./_astro/index.astro_astro_type_script_index_0_lang.D1fxKMGO.js","./_astro/manrope-cyrillic-wght-normal.CxyjsQmI.woff2","./_astro/manrope-extra-wght-normal.3zZWPSWo.woff2","./_astro/manrope-greek-wght-normal.v5EedjdI.woff2","./_astro/manrope-latin-ext-wght-normal.pZew50i2.woff2","./_astro/manrope-latin-wght-normal.DJf-PKTH.woff2","./_astro/manrope-vietnamese-wght-normal.DbIfQeFN.woff2","./_astro/models.BQqIk4oB.webp","./_astro/ort-wasm-simd-threaded.asyncify-AkdHdxrx.wasm","./_astro/oswald-cyrillic-ext-wght-normal.DdXlgcsj.woff2","./_astro/oswald-cyrillic-wght-normal.CWgTmfrE.woff2","./_astro/oswald-extra-wght-normal.BmOxGWw2.woff2","./_astro/oswald-latin-ext-wght-normal.C3L2sSwD.woff2","./_astro/oswald-latin-wght-normal.D3M4q0oB.woff2","./_astro/oswald-vietnamese-wght-normal.8cZexqtv.woff2","./_astro/worker-DwGlGU14.js","./apple.png","./catalog.gz","./guide.gz","./icon.png","./index.html","./manifest.webmanifest","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/worker.min.js","./photos.gz","./small.png"];
const root = self.registration.scope;
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const store = await caches.open(cacheName);
      await store.addAll(
        assets
          .filter((x) => !x.endsWith(".wasm") && !x.includes("/deep-"))
          .map((x) => new Request(new URL(x, root), { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("hw-garage-") && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    u = new URL(req.url);
  if (req.method !== "GET") return;
  if (
    req.url.startsWith(root) &&
    u.pathname.endsWith("/guide.gz") &&
    req.cache === "no-store"
  ) {
    event.respondWith(
      (async () => {
        const store = await caches.open(cacheName);
        const fresh = await fetch(req);
        if (fresh.ok)
          await store.put(new URL("guide.gz", root).href, fresh.clone());
        return fresh;
      })(),
    );
    return;
  }
  if (req.url.startsWith(root) && !u.pathname.endsWith("/prices.json")) {
    event.respondWith(
      (async () => {
        const store = await caches.open(cacheName);
        const key =
          req.mode === "navigate" ? new URL("index.html", root).href : req.url;
        const hit = await store.match(key);
        if (hit) return hit;
        const response = await fetch(req);
        if (
          response.ok &&
          (u.pathname.endsWith(".wasm") || u.pathname.includes("/deep-"))
        ) {
          try {
            await store.put(key, response.clone());
          } catch {}
        }
        return response;
      })(),
    );
  } else if (
    (u.hostname === "hotwheelsdb.com" && u.pathname.startsWith("/images/")) ||
    (u.hostname === "www.hwcgarage.com" && u.pathname.startsWith("/_img/")) ||
    (u.hostname === "www.southtexasdiecast.com" &&
      u.pathname.startsWith("/hwguide/images/")) ||
    (u.hostname === "static.wikia.nocookie.net" &&
      u.pathname.startsWith("/hotwheels/images/"))
  ) {
    event.respondWith(
      (async () => {
        const store = await caches.open(cacheName),
          hit = await store.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        if (r.ok || r.type === "opaque") {
          const keys = (await store.keys()).filter((x) =>
            x.url.startsWith(u.origin),
          );
          if (keys.length >= 35) await store.delete(keys[0]);
          try {
            await store.put(req, r.clone());
          } catch {}
        }
        return r;
      })(),
    );
  }
});
