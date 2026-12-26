// Keeps the whole app on the phone, so it opens without internet.
// demo/build.sh fills in the version and the file list.
const CACHE = "demo-409c0e5825b6";
const FILES = ["./", "app.css", "app.js", "chart.js", "data/20261202.json", "data/20261205.json", "data/20261206.json", "data/20261207.json", "data/20261208.json", "data/20261209.json", "data/20261212.json", "data/20261213.json", "data/20261214.json", "data/20261215.json", "data/20261216.json", "data/20261219.json", "data/20261220.json", "data/20261221.json", "data/20261226.json", "data/days.json", "fonts/vazirmatn-400.woff2", "fonts/vazirmatn-600.woff2", "fonts/vazirmatn-800.woff2", "icons/badge.png", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon.svg", "index.html", "manifest.webmanifest", "vendor/lightweight-charts.js"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // "reload" skips the browser's own cache, which may still hold older files.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("demo-") && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(event.request, { ignoreSearch: true })) ?? fetch(event.request);
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { code } = event.notification.data;
  event.waitUntil((async () => {
    const [page] = await self.clients.matchAll({ type: "window" });
    if (!page) return self.clients.openWindow(`./#${code}`);
    page.postMessage({ code });
    return page.focus();
  })());
});
