// Sube este número cuando cambies la lista de archivos del precaché.
const CACHE_NAME = 'gym-track-v2';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './css/main.css',
  './css/variables.css',
  './css/components.css',
  './js/main.js',
  './js/core/state.js',
  './js/core/storage.js',
  './js/core/api.js',
  './js/core/utils.js',
  './js/modules/auth.js',
  './js/modules/ejercicios.js',
  './js/modules/rutinas.js',
  './js/modules/entreno.js',
  './js/modules/timer.js',
  './js/modules/progreso.js',
  './js/modules/compartir.js',
  './js/modules/importar.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      // Si un archivo falla, los demás igual se guardan (addAll falla todo o nada)
      Promise.all(ASSETS.map(url => cache.add(url).catch(() => {})))
    )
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

// Red primero: siempre sirve la versión más nueva y usa la caché solo si no hay internet.
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;     // CDN (Chart.js), etc.
  if (url.pathname.includes('/api/')) return;           // la API siempre va por red

  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) {
          const copia = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copia));
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
  );
});
