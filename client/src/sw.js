// The service worker keeps the app itself (not your data) on the phone, so Buildora also opens without internet.
// The build fills in FILES and VERSION (see vite.config.js). A new version replaces the old one.
const FILES = self.__FILES__;
const CACHE = `buildora-${self.__VERSION__}`;
const PATIENCE_MS = 4000; // with one bar of signal, the copy is better than waiting

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((file) => new Request(file, { cache: file === '/' ? 'reload' : 'default' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((name) => name.startsWith('buildora-') && name !== CACHE);
    await Promise.all(old.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

// Every address of the app is the same page. The newest one if we can get it, else the copy.
async function page(request) {
  const copy = await caches.match('/');
  if (!copy) return fetch(request);
  const patience = new Promise((resolve) => { setTimeout(resolve, PATIENCE_MS); });
  const answer = await Promise.race([fetch(request).catch(() => null), patience]);
  return answer?.ok ? answer : copy;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // The API and the photos are other addresses: they never go through here
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (FILES.includes(url.pathname)) event.respondWith(caches.match(url.pathname).then((copy) => copy || fetch(request)));
});
