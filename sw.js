const APP_CACHE = "golf-3d-app-v14";
const DATA_CACHE = "golf-3d-data-v4";
const APP_SHELL = [
  "./",
  "./index.html",
  "./app.js?v=14",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
];
const COURSE_DATA = [
  "./courses/palmer/manifest.json",
  "./courses/utgc/manifest.json",
  "./courses/bailey/manifest.json",
  "./courses/whispering/manifest.json",
  ...Array.from({ length: 27 }, (_, i) => `./courses/palmer/h${String(i + 1).padStart(2, "0")}.json`),
  ...Array.from({ length: 18 }, (_, i) => `./courses/utgc/h${String(i + 1).padStart(2, "0")}.json`),
  ...Array.from({ length: 18 }, (_, i) => `./courses/bailey/h${String(i + 1).padStart(2, "0")}.json`),
  ...Array.from({ length: 18 }, (_, i) => `./courses/whispering/h${String(i + 1).padStart(2, "0")}.json`),
];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(APP_CACHE).then(c => c.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== APP_CACHE && k !== DATA_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => {
        // Warm offline course JSON cache in the background without blocking updates
        caches.open(DATA_CACHE).then(c =>
          Promise.all(COURSE_DATA.map(u => c.match(u).then(hit => hit ? null : c.add(u).catch(() => {}))))
        );
      })
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.hostname.includes("open-meteo.com")) {
    e.respondWith(fetch(e.request).catch(() => new Response("{}", { status: 503 })));
    return;
  }
  if (url.origin !== location.origin) return;

  const isAppShell = e.request.mode === "navigate"
    || url.pathname.endsWith("/")
    || url.pathname.endsWith(".html")
    || url.pathname.endsWith(".js")
    || url.pathname.endsWith(".webmanifest");

  if (isAppShell) {
    // Network-first so code updates appear immediately on refresh; offline falls back to cache
    e.respondWith(
      fetch(e.request, { cache: "no-store" }).then(resp => {
        if (resp.ok) {
          const clone = resp.clone();
          caches.open(APP_CACHE).then(c => c.put(e.request, clone));
        }
        return resp;
      }).catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }

  // Course JSONs & icons: cache-first for instant offline hole switching
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request).then(resp => {
      if (resp.ok) {
        const clone = resp.clone();
        caches.open(DATA_CACHE).then(c => c.put(e.request, clone));
      }
      return resp;
    }))
  );
});
