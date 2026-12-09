// Target: Syrnik — ежедневный огонёк с бонусами E и устойчивые таймеры.
const CACHE_NAME = 'target-syrnik-cart-v17-advent';
const FILES = ['./index.html', './advent.js', './advent-goals.json', './advent-config.json', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys
      .filter(key => (key.startsWith('focus-goals-static-') || key.startsWith('target-syrnik-cart-')) && key !== CACHE_NAME)
      .map(key => caches.delete(key)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if(new URL(request.url).pathname.endsWith('/api/advent'))return;
  if(request.method !== 'GET' || new URL(request.url).origin !== self.location.origin)return;
  event.respondWith(
    fetch(request, {cache:'no-store'}).then(response => {
      if(response.ok && new URL(request.url).pathname.endsWith('/index.html')){
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy)));
      }
      return response;
    }).catch(() => caches.match(request.mode === 'navigate' ? './index.html' : request))
  );
});
