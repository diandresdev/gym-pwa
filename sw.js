const CACHE_NAME = 'gym-track-v1';
const ASSETS = [
  './',
  './index.html',
  './css/main.css',
  './css/variables.css',
  './css/components.css',
  './js/main.js',
  './js/core/state.js',
  './js/core/storage.js',
  './js/core/api.js',
  './js/modules/auth.js',
  './js/modules/ejercicios.js',
  './js/modules/rutinas.js',
  './js/modules/entreno.js',
  './js/modules/timer.js',
  './js/modules/progreso.js',
  './js/modules/compartir.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.url.includes('/api/')) {
    return; // Las peticiones a PHP y NeonDB siempre van por red
  }

  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request))
  );
});