'use strict';

// Fast edge filter for requests originating from Donut Watch itself.
// Note: Cross-origin iframe sub-requests are isolated by browsers (SOP) and
// require a browser extension or DNS blocker (e.g., Donut AdBlocker) to block.
const BLOCKED_AD_HOST_RX = /(?:^|\.)(?:doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.com|pagead2\.googlesyndication\.com|googletagmanager\.com|google-analytics\.com|adnxs\.com|adsrvr\.org|advertising\.com|rubiconproject\.com|pubmatic\.com|openx\.net|casalemedia\.com|criteo\.com|criteo\.net|taboola\.com|outbrain\.com|revcontent\.com|mgid\.com|zergnet\.com|teads\.tv|spotxchange\.com|springserve\.com|smartadserver\.com|indexww\.com|bidswitch\.net|sharethrough\.com|triplelift\.com|yieldmo\.com|sovrn\.com|lijit\.com|media\.net|amazon-adsystem\.com|popads\.net|popcash\.net|propellerads\.com|monetag\.com|adsterra\.com|profitableratecpm\.com|highperformanceformat\.com|exoclick\.com|juicyads\.com|trafficjunky\.net|clickadu\.com|hilltopads\.net|galaksion\.com|onclkds\.com|pushground\.com|richpush\.co|adcash\.com|aclib\.com|acscdn\.com|histats\.com|yandexadexchange\.net|mc\.yandex\.ru|clarity\.ms|hotjar\.com|segment\.io|mixpanel\.com|amplitude\.com|scorecardresearch\.com|quantserve\.com|bluekai\.com|krxd\.net|demdex\.net|adform\.net|adcolony\.com|unityads\.unity3d\.com|applovin\.com|vungle\.com|inmobi\.com|ironsrc\.com|coinhive\.com|coin-hive\.com|cryptoloot\.pro|jsecoin\.com|miner\.pr0gramm\.com|brightadnetwork\.com|chiripaethenes\.com|hai8g\.com|flooderrr\.store|gussiessmutchy\.com|wpnxiswpuyrfn\.icu|capitalhospitals\.org|umommy\.cyou|moonflix\.website|d7oc8z3lu6svo\.cloudfront\.net)$/i;

const BLOCKED_PATH_RX = /(?:\/popunder|\/prebid|\/adserver|\/pagead\/|\/syndication\/|\/tracking\/pixel)/i;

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
  if (req.method !== 'GET' && req.method !== 'POST') return;
  try {
    const url = new URL(req.url);
    if (url.origin === self.location.origin) {
      if (req.method === 'GET') {
        const isCode = req.mode === 'navigate' || /\.(?:html|js|css|json)(?:$|\?)/i.test(url.pathname + url.search);
        if (isCode) {
          event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => fetch(req)));
          return;
        }
      }
      return;
    }
    const host = url.hostname.toLowerCase();
    if (BLOCKED_AD_HOST_RX.test(host) || (req.destination === 'script' && BLOCKED_PATH_RX.test(url.pathname))) {
      event.respondWith(new Response('', { status: 204, statusText: 'Blocked by Donut Watch Shield' }));
      return;
    }
  } catch {}
  event.respondWith(fetch(req));
});
