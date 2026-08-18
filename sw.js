// sw.js — offline app-shell caching.
// Bump CACHE_VERSION whenever you change any file below so returning
// visitors pick up the new build instead of a stale cached copy.
const CACHE_VERSION = 'ironlog-v1';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/main.js',
  './js/router.js',
  './js/db.js',
  './js/store.js',
  './js/theme.js',
  './js/icons.js',
  './js/utils/helpers.js',
  './js/components/modal.js',
  './js/components/toast.js',
  './js/components/timer.js',
  './js/components/chart.js',
  './js/views/shared.js',
  './js/views/dashboard.js',
  './js/views/schedule.js',
  './js/views/session.js',
  './js/views/analytics.js',
  './js/views/settings.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(names.filter((n) => n !== CACHE_VERSION).map((n) => caches.delete(n)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // let CDN requests (Chart.js, fonts) hit the network normally

  if (req.mode === 'navigate') {
    // Network-first for the app shell itself, so a fresh deploy is picked
    // up as soon as the phone is online; falls back to cache offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, res.clone()));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Stale-while-revalidate for everything else same-origin (css/js/icons).
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, res.clone()));
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
