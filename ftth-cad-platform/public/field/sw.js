// FTTH Field service worker: keeps the app on the phone so it opens with no internet.
const VERSION = "aa4fc4fa";
const CACHE = "ftth-field-" + VERSION;
const FILES = ["index.html", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png"];

self.addEventListener("install", (e) => {
  // a new version takes over by itself: no button to press, the drawings stay in IndexedDB
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("ftth-field-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("message", (e) => { if (e.data === "skip") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // a file shared to the app (WhatsApp -> Share -> FTTH Field)
  if (e.request.method === "POST" && url.pathname.endsWith("/share")) {
    e.respondWith((async () => {
      try {
        const form = await e.request.formData(), f = form.get("file");
        if (f && f.size) await (await caches.open("ftth-share")).put("shared-file", new Response(f, { headers: { "x-name": encodeURIComponent(f.name || "") } }));
      } catch (err) {}
      return Response.redirect(new URL("index.html?shared=1", scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== "GET") return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    if (e.request.mode === "navigate") return (await c.match("index.html")) || fetch(e.request);
    return (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request);
  })());
});
