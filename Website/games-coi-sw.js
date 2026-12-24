// Enable Cross-Origin-Opener-Policy & Cross-Origin-Embedder-Policy (credentialless)
// scoped to /games/ so cross-origin WebGPU/SharedArrayBuffer ports (like GTA V) can run inline.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (req.mode !== 'navigate' && req.destination !== 'document') return;

  event.respondWith(
    fetch(req).then(response => {
      if (!response || response.status === 0 || response.type === 'opaqueredirect') {
        return response;
      }
      const headers = new Headers(response.headers);
      headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
      headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    }).catch(() => fetch(req))
  );
});
