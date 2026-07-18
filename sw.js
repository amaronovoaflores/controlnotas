const CACHE_NAME = 'controlnotas-v10';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/app.js',
  './js/db.js',
  './js/calc.js',
  './js/malla-parser.js',
  './js/pdf-extractor.js',
  './js/vendor/pdfjs/pdf.min.js',
  './js/vendor/pdfjs/pdf.worker.min.js',
  './js/render/componentes.js',
  './js/render/perfil.js',
  './js/render/dashboard.js',
  './js/render/curso.js',
  './js/render/simulador.js',
  './js/render/ponderado.js',
  './js/render/malla.js',
  './js/render/historial.js',
  './js/render/ajustes.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  // Se pide cada recurso con {cache:'reload'} para saltarse la caché HTTP
  // del navegador — si no, una copia vieja ahí podría "recachearse" como
  // si fuera nueva y una actualización de versión no se notaría nunca.
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.all(APP_SHELL.map((url) => fetch(url, { cache: 'reload' }).then((res) => cache.put(url, res))))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request, { cache: 'no-store' })
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
