// RGS portal service worker: keeps the app's code and the field pages on the phone so they open with no
// signal. Only field pages are kept (scaffolds, tags, inspections, designs, today), never finance or HR.
// Names and patterns match src/lib/offline-queue.ts.
const PAGE_CACHE = "rgs-pages-v1";
const STATIC_CACHE = "rgs-static-v1";
const KEEP = [PAGE_CACHE, STATIC_CACHE];
const FIELD = [/^\/$/, /^\/today$/, /^\/scaffolds(\/[^/]+(\/inspect)?)?$/, /^\/tag\/[^/]+$/, /^\/designs$/, /^\/inspections$/];
const PRECACHE = ["/offline", "/icons/icon-192.png", "/icons/icon-512.png", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(STATIC_CACHE);
    await c.addAll(PRECACHE);
    // the no-signal page also needs its own code and styles, or it cannot draw itself with no signal
    const page = await c.match("/offline");
    const html = page ? await page.text() : "";
    const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))];
    await Promise.all(assets.map((a) => c.add(a).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("rgs-") && !KEEP.includes(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

/** A copy of the response stamped with the time it was saved, so the page can say how old it is. */
async function stamped(res) {
  const h = new Headers(res.headers);
  h.set("x-rgs-saved-at", new Date().toISOString());
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return; // server actions and uploads always go to the network
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // the app's code and styles never change under the same name: phone copy first
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC_CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }

  // in-app navigation data: network only. When it fails the app reloads the page, which is answered below.
  if (req.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  if (req.mode === "navigate") {
    const field = FIELD.some((r) => r.test(url.pathname));
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        // keep a fresh copy of field pages; skip sign-in redirects and errors
        if (field && res.ok && !res.redirected) { const copy = await stamped(res.clone()); (await caches.open(PAGE_CACHE)).put(url.pathname + url.search, copy); }
        return res;
      } catch {
        const saved = await caches.match(url.pathname + url.search, { cacheName: PAGE_CACHE });
        return saved || (await caches.match("/offline")) || new Response("No signal", { status: 503 });
      }
    })());
  }
});
