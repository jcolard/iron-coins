const CACHE_NAME = 'ironcoins-shell-v3';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/data.js',
  './js/storage.js',
  './js/imageCache.js',
  './js/fx.js',
  './js/timer.js',
  './js/goals.js',
  './js/stats.js',
  './js/app.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/exercises/tractions.webp',
  './assets/exercises/chest-press.webp',
  './assets/exercises/seated-cable-rows.webp',
  './assets/exercises/leaning-lateral-raise.webp',
  './assets/exercises/pushdown-straight-bar.webp',
  './assets/exercises/vertical-leg-press.webp',
  './assets/exercises/romanian-deadlift.webp',
  './assets/exercises/cable-curl.webp',
  './assets/exercises/hip-thrust.webp',
  './assets/exercises/face-pull.webp',
  './assets/exercises/cable-overhead-extension.webp',
  './assets/exercises/brachialis-curl.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// Stale-While-Revalidate: instant offline-first serving + silent cache refresh when online
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        const networkPromise = fetch(event.request)
          .then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              cache.put(event.request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }

        return networkPromise.then((response) => {
          if (response) return response;
          if (event.request.mode === 'navigate') {
            return cache.match('./index.html');
          }
          return new Response('', { status: 503, statusText: 'Offline' });
        });
      })
    )
  );
});
