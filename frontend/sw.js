const CACHE_NAME = 'sh-app-__ASSET_VERSION__';

const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/icon.svg',
  '/css/app.css',
  '/css/art-deco.css',
  '/js/app.js',
  '/js/art.js',
  '/js/feedback.js',
  '/js/helpers.js',
  '/js/rules-data.js',
  '/js/timer.js',
  '/js/views-board.js',
  '/js/views-box.js',
  '/js/views-game.js',
  '/js/views-lobby.js',
  '/js/views-recap.js',
  '/js/views-rules.js',
  '/api/config',
  '/api/themes/classic',
  '/socket.io/socket.io.js',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          const res = await fetch(url, { cache: 'reload' });
          if (res.ok) await cache.put(url, res);
        })
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('sh-app-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === '/sw.js' || url.pathname === '/health') return;
  if (url.pathname.startsWith('/api/rooms/')) return;
  if (url.pathname.startsWith('/socket.io/') && url.pathname !== '/socket.io/socket.io.js') return;

  // HTML-navigaties (/, /doos, /regels, /board/CODE): online eerst, anders gecachte app-shell.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match('/')) || (await cache.match(req));
        })
    );
    return;
  }

  // Bestanden & /api/config + /api/themes/*: network-first, met cache-fallback voor offline gebruik.
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy));
        }
        return res;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(req)) || (await cache.match(url.pathname));
      })
  );
});