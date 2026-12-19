/* Werkstatt-Planer – Service Worker (100 % relative Pfade, Offline-First) */
'use strict';

const CACHE_NAME = 'werkstatt-planer-v2';
const FONT_CACHE = 'werkstatt-planer-fonts-v2';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles.css',
  './js/util.js',
  './js/db.js',
  './js/store.js',
  './js/art.js',
  './js/ui.js',
  './js/forms.js',
  './js/harada.js',
  './js/planner.js',
  './js/goals.js',
  './js/stats.js',
  './js/app.js'
];

const OPTIONAL_ASSETS = [
  './assets/apple-touch-icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/paper-texture.webp',
  './assets/ornament-header.png',
  './assets/stamp-done.png',
  './assets/empty-state.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    // Grafiken separat laden – selbst wenn eine optionale Grafik ersetzt/entfernt wurde, bleibt der SW stabil
    await Promise.allSettled(OPTIONAL_ASSETS.map((url) => cache.add(url)));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k !== CACHE_NAME && k !== FONT_CACHE)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 1) Navigation: Network-First mit Offline-Fallback auf ./index.html
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const net = await fetch(req);
        if (net && net.ok && url.origin === self.location.origin) {
          const cache = await caches.open(CACHE_NAME);
          cache.put('./index.html', net.clone());
        }
        return net;
      } catch (err) {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // 2) Google Fonts (Stylesheet & Schriftdateien): Cache-First
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const net = await fetch(req);
        if (net && (net.ok || net.type === 'opaque')) {
          cache.put(req, net.clone());
        }
        return net;
      } catch (err) {
        return new Response('', { status: 504, statusText: 'Offline' });
      }
    })());
    return;
  }

  // 3) Eigene Assets & Skripte: Cache-First mit Nachladen
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req, { ignoreSearch: false });
      if (cached) return cached;
      try {
        const net = await fetch(req);
        if (net && net.ok) cache.put(req, net.clone());
        return net;
      } catch (err) {
        const fallback = await cache.match(req, { ignoreSearch: true });
        return fallback || Response.error();
      }
    })());
  }
});
