const CACHE_PREFIX = 'sf-community-offline-';
const CACHE = CACHE_PREFIX + '1';
const OFFLINE = new URL('./offline.html', self.location.href).href;
const ICON = new URL('./assets/apple-touch-icon.png', self.location.href).href;
const ROOT = new URL('./', self.location.href).href;
const INDEX = new URL('./index.html', self.location.href).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([OFFLINE, ICON]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  if (request.url === ICON || request.url === OFFLINE) {
    event.respondWith(caches.open(CACHE).then(async cache =>
      (await cache.match(request.url)) || fetch(request)));
    return;
  }

  if (request.mode !== 'navigate') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  if (url.href !== ROOT && url.href !== INDEX) return;
  event.respondWith(fetch(request, {cache:'no-cache'}).catch(async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(OFFLINE)) || Response.error();
  }));
});
