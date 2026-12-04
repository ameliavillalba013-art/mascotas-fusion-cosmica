'use strict';
const CACHE = 'fc-offline-v6-animal-chain';
const FILES = [
  './index.html', './game-rules.js', './rewarded-bridge.js',
  './visual-renderer.js', './visual-style.css',
  './vendor/matter.min.js', './manifest.json', './privacidad.html',
  './icon-192.png', './icon-512.png'
];
const allowed = new Set(FILES.map(file => new URL(file, self.location.href).href));
self.addEventListener('install', event => {
  // A new worker must not fill its new cache with the previous HTTP-cached shell.
  const freshFiles = FILES.map(file => new Request(new URL(file, self.location.href), { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(freshFiles)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('fc-offline-') && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const pathWithoutQuery = url.origin + url.pathname;
  const isGameNavigation = request.mode === 'navigate' &&
    (url.pathname === new URL('./', self.location.href).pathname ||
     pathWithoutQuery === new URL('./index.html', self.location.href).href);
  if (!isGameNavigation && !allowed.has(pathWithoutQuery)) return;
  // Cache only the app shell. Never cache ads or make offline reward promises.
  event.respondWith(caches.open(CACHE).then(async cache => {
    const key = isGameNavigation ? new URL('./index.html', self.location.href).href : pathWithoutQuery;
    return (await cache.match(key)) || fetch(request);
  }));
});
