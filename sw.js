const CACHE = "scan-document-poc-shell-v3";
const SHELL = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest", "./config.js",
  "./vendor/pdf-lib.min.js", "./src/app.mjs", "./src/auth.mjs", "./src/core.mjs", "./src/document-catalog.mjs",
  "./src/pdf.mjs", "./src/queue.mjs", "./templates/dummy-blank-form.pdf"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  if (event.request.mode === "navigate" || new URL(event.request.url).pathname.endsWith("/config.js")) {
    event.respondWith(fetch(event.request).then(response => {
      if (response.ok) caches.open(CACHE).then(cache => cache.put(event.request, response.clone()));
      return response;
    }).catch(() => caches.match(event.request)));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
    if (response.ok) caches.open(CACHE).then(cache => cache.put(event.request, response.clone()));
    return response;
  })));
});
