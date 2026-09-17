
const PREFIX = 'adhkaar-' + new URL(self.registration.scope).pathname + '-';
const CACHE = PREFIX + '852dfea0f053775a';
const URLS = ["assets/Manrope-latin-DHIcAJRg.woff2","assets/index-B5O0tqC2.css","assets/index-tgv2BmyP.js","index.html","manifest.webmanifest","icons/mark.svg","icons/icon-192.png","icons/icon-512.png","OFL-Manrope.txt"].map(path => new URL(path, self.registration.scope).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(URLS)));
});
self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(new URL('index.html', self.registration.scope).href)).then(response => response || fetch(event.request)));
  } else if (URLS.includes(url.href)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(event.request)).then(response => response || fetch(event.request)));
  }
});
