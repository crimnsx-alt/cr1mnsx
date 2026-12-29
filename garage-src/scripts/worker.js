const cacheName = "hw-garage-VERSION_ID",
  assets = ASSET_LIST;
const root = self.registration.scope;
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const store = await caches.open(cacheName);
      await store.addAll(
        assets.map((x) => new Request(new URL(x, root), { cache: "reload" })),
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
  if (req.url.startsWith(root) && !u.pathname.endsWith("/prices.json")) {
    event.respondWith(
      (async () => {
        const store = await caches.open(cacheName);
        const key =
          req.mode === "navigate" ? new URL("index.html", root).href : req.url;
        return (await store.match(key)) || fetch(req);
      })(),
    );
  } else if (
    u.hostname === "static.wikia.nocookie.net" &&
    u.pathname.startsWith("/hotwheels/images/")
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
