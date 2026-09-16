import { defineConfig } from "vite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export default defineConfig({
  base: "./",
  plugins: [
    {
      name: "adhkaar-offline-shell",
      generateBundle(_, bundle) {
        const files = Object.keys(bundle);
        const digest = createHash("sha256");
        for (const file of files.sort())
          digest.update(String(bundle[file].code || bundle[file].source));
        const publicFiles = [
          "manifest.webmanifest",
          "icons/mark.svg",
          "icons/icon-192.png",
          "icons/icon-512.png",
          "OFL-Manrope.txt",
        ];
        // Vite emits HTML after this hook. Include it explicitly and hash source/public assets too.
        digest.update(readFileSync("index.html"));
        for (const file of publicFiles)
          digest.update(readFileSync(`public/${file}`));
        const version = digest.digest("hex").slice(0, 16);
        const precache = [...new Set([...files, "index.html", ...publicFiles])];
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `
const PREFIX = 'adhkaar-' + new URL(self.registration.scope).pathname + '-';
const CACHE = PREFIX + '${version}';
const URLS = ${JSON.stringify(precache)}.map(path => new URL(path, self.registration.scope).href);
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
`,
        });
      },
    },
  ],
});
