/* Runtime cache for the virtual visit. Keeps previously visited content usable
 * on an unstable connection without preloading the full exhibition. */
var CACHE_NAME = 'jimbolia-visit-v10';
var APP_SHELL = [
  './', 'index.html', 'style.css', 'data.js', 'index.js', 'site.webmanifest',
  'vendor/marzipano.js', 'vendor/bowser.min.js', 'vendor/screenfull.min.js'
];

self.addEventListener('install', function(event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function(cache) {
    return cache.addAll(APP_SHELL);
  }).then(function() { return self.skipWaiting(); }));
});

self.addEventListener('activate', function(event) {
  event.waitUntil(caches.keys().then(function(keys) {
    return Promise.all(keys.filter(function(key) { return key !== CACHE_NAME; }).map(function(key) {
      return caches.delete(key);
    }));
  }).then(function() { return self.clients.claim(); }));
});

function cacheFirst(request) {
  return caches.match(request).then(function(cached) {
    if (cached) return cached;
    return fetch(request).then(function(response) {
      if (response && response.ok) caches.open(CACHE_NAME).then(function(cache) { cache.put(request, response.clone()); });
      return response;
    });
  });
}

self.addEventListener('fetch', function(event) {
  var request = event.request;
  var url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(function() { return caches.match('index.html'); }));
    return;
  }
  if (/\/(tiles|pictures|assets|pdf)\//.test(url.pathname) || /\.(glb|jpg|jpeg|png|webp|pdf)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});
