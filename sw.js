const CACHE_NAME = 'gym-track-v3.0'; // súbelo cuando cambies archivos para forzar la actualización
const CHART_CDN = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js';

// Todo lo necesario para abrir la app SIN internet (rutas relativas: funcionan en cualquier carpeta)
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './css/main.css',
  './css/variables.css',
  './css/components.css',
  './css/dynamic.css',
  './js/main.js',
  './js/core/api.js',
  './js/core/state.js',
  './js/core/storage.js',
  './js/core/ui.js',
  './js/modules/auth.js',
  './js/modules/compartir.js',
  './js/modules/ejercicios.js',
  './js/modules/entreno.js',
  './js/modules/inicio.js',
  './js/modules/progreso.js',
  './js/modules/rutinas.js',
  './js/modules/timer.js',
  CHART_CDN
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // allSettled: si un archivo falla, el resto igual se guarda
      Promise.allSettled(ASSETS.map(async (url) => {
        const externo = url.startsWith('http');
        const resp = await fetch(url, externo ? { mode: 'no-cors' } : {});
        await cache.put(url, resp);
      }))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Red primero (siempre ves lo último) y caché como respaldo sin conexión
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.url.includes('/api/')) return;

  event.respondWith(
    fetch(request)
      .then((resp) => {
        if (resp && (resp.status === 200 || resp.type === 'opaque')) {
          const copia = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(request, copia));
        }
        return resp;
      })
      .catch(async () => {
        const enCache = await caches.match(request);
        if (enCache) return enCache;
        if (request.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      })
  );
});
