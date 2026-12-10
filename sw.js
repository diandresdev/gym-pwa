const CACHE_NAME = 'gym-track-v3.1-prod'; // Eliminación de sesiones, Plus Jakarta Sans, nav 74px y ajuste 100dvh Entrenar
const ASSETS = [
  '/',
  '/index.html',
  '/css/main.css',
  '/css/components.css',
  '/css/variables.css',
  '/js/main.js',
  '/js/modules/entreno-ui.js',
  '/js/modules/entreno.js',
  '/js/modules/progreso.js',
  '/js/modules/ejercicios.js',
  '/js/modules/rutinas.js',
  '/js/modules/timer.js'
];

// 1. Instalar y forzar el control inmediato
self.addEventListener('install', (event) => {
  self.skipWaiting(); // Obliga al nuevo Service Worker a activarse al instante
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

// 2. Limpiar cachés viejos al activarse
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  return self.clients.claim(); // Toma el control de todas las ventanas abiertas
});

// 3. Estrategia: Network First (Red primero, Caché de respaldo)
self.addEventListener('fetch', (event) => {
  // Ignorar peticiones a la API (PHP) para que siempre sean en vivo
  if (event.request.url.includes('/api/')) return;

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        // Si hay red y responde bien, actualizamos el caché silenciosamente
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        // Si no hay red (offline), devolvemos lo que hay en caché
        return caches.match(event.request);
      })
  );
});