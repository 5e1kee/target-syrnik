const CACHE = 'target-syrnik-cart-v19-pages';
const scope = self.registration.scope;
const index = new URL('index.html', scope).href;
const files = ['index.html', 'advent.js', 'advent-goals.json', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png'].map(file => new URL(file, scope).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(files.map(url => new Request(url, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('target-syrnik-cart-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const key = request.mode === 'navigate' && url.href === scope ? index : url.href;
  if (!files.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request, {cache: 'no-cache'});
      if (response.ok) {
        try { await cache.put(key, response.clone()); } catch { /* Continue with the network response. */ }
        return response;
      }
      return await cache.match(key) || response;
    } catch (error) {
      const saved = await cache.match(key);
      if (saved) return saved;
      throw error;
    }
  })());
});
