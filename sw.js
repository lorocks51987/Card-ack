var CACHE_NAME = 'card-ack-v11';
var ASSETS = ['/', '/index.html', '/pessoal.html', '/pessoal', '/bio.html', '/bio', '/qr.js', '/manifest.json', '/favicon.svg', '/favicon.png', '/icon-192.png', '/favicon-pessoal.svg', '/favicon-pessoal.png', '/icon-pessoal-192.png', '/logo-shield-ack.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE_NAME).then(function (c) { return c.addAll(ASSETS); }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

// Network-First: pega sempre a versao mais nova da Vercel e cai pro cache se estiver offline
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(function (resp) {
      if (resp && resp.status === 200) {
        var copy = resp.clone();
        caches.open(CACHE_NAME).then(function (c) { c.put(e.request, copy); });
      }
      return resp;
    }).catch(function () {
      return caches.match(e.request).then(function (cached) {
        return cached || caches.match('/index.html');
      });
    })
  );
});
