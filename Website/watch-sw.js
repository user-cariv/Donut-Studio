'use strict';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  try {
    const url = new URL(req.url);
    if (url.origin === self.location.origin) {
      const isCode = req.mode === 'navigate' || /\.(?:html|js|css|json)(?:$|\?)/i.test(url.pathname + url.search);
      if (isCode) {
        event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => fetch(req)));
        return;
      }
    }
  } catch {}
  event.respondWith(fetch(req));
});
