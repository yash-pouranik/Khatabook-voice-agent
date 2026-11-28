const cacheName = "pandey-shell-v3";
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(["/", "/manifest.webmanifest", "/pwa-icon.svg"])));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("pandey-shell-") && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  const isShell = url.pathname === "/" || url.pathname.startsWith("/_next/static/") || ["style", "script", "font"].includes(event.request.destination);
  if (!isShell) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) void caches.open(cacheName).then(cache => cache.put(event.request, response.clone()));
    return response;
  }).catch(async () => (await caches.match(event.request)) || (event.request.mode === "navigate" ? caches.match("/") : undefined)));
});
