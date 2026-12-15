const CACHE_NAME = 'ironcoins-shell-v8';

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
  './js/routine.js',
  './js/calendar.js',
  './js/journal.js',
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
  './assets/exercises/brachialis-curl.webp',
  './assets/routine/plank.webp',
  './assets/routine/side-plank.webp',
  './assets/routine/dead-bug.webp',
  './assets/routine/hip-flexor-lunge.webp',
  './assets/routine/hip-mobility.webp',
  './assets/routine/thoracic-opener.webp'
];

function isCodeAsset(pathname) {
  return (
    pathname.endsWith('/') ||
    pathname.endsWith('.html') ||
    pathname.endsWith('.js') ||
    pathname.endsWith('.css') ||
    pathname.endsWith('.json')
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL.map((url) =>
            fetch(new Request(url, { cache: 'reload' }))
              .then((resp) => {
                if (resp && resp.ok) return cache.put(url, resp);
              })
              .catch(() => null)
          )
        )
      )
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

// Network-First for HTML/CSS/JS (always fresh when online, instant cache fallback when offline)
// Cache-First for immutable exercise images & icons
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (isCodeAsset(url.pathname) || event.request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(event.request, { cache: 'no-cache' })
          .then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              cache.put(event.request, response.clone());
            }
            return response;
          })
          .catch(() =>
            cache.match(event.request).then((cached) => {
              if (cached) return cached;
              if (event.request.mode === 'navigate') return cache.match('./index.html');
              return new Response('', { status: 503, statusText: 'Offline' });
            })
          )
      )
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              cache.put(event.request, response.clone());
            }
            return response;
          })
          .catch(() => new Response('', { status: 503, statusText: 'Offline' }));
      })
    )
  );
});
