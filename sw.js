// Must match APP_VERSION in js/etiketter.js, and the list must hold every file that the app loads.
// verktyg/test.js checks both.
const CACHE_NAME = 'odlingsapp-v12'; // KARTA:offline
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './css/sheet.css',
  './css/map.css',
  './js/crops.js',
  './js/berries.js',
  './js/trees.js',
  './js/boxes.js',
  './js/etiketter.js',
  './js/geo.js',
  './js/model.js',
  './js/sun.js',
  './js/season.js',
  './js/advice.js',
  './js/sheet.js',
  './js/map.js',
  './js/ui-delat.js',
  './js/ui-kort.js',
  './js/ui-dagbok.js',
  './js/ui-lada.js',
  './js/ui-idag.js',
  './js/ui-grodor.js',
  './js/ui-installningar.js',
  './js/app.js',
  './js/exempel.js',
  './js/sjalvtest.js',
  './tomter/uppland-2000.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first: always fetch the latest version when online (so a single
// reload shows updates), fall back to cache only when offline in the garden.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(async () => {
        // The page is the same whatever stands after the question mark.
        const page = event.request.mode === 'navigate';
        const hit = await caches.match(event.request, { ignoreSearch: page });
        return hit || (page && await caches.match('./index.html')) || Response.error();
      })
  );
});
