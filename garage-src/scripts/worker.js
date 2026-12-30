const cacheName = "hw-garage-VERSION_ID",
  assets = ASSET_LIST;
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
