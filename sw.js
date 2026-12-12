// Service worker: lets MoveWell open offline after the first visit and makes
// it installable. App files are fetched fresh when online (falling back to
// the saved copy offline); the movement tracker and fonts, which never
// change for a given address, are served from the saved copy.

const VERSION = '20261212photocrop';
const APP_CACHE = `movewell-app-${VERSION}`;
const CDN_CACHE = 'movewell-cdn-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'logo/mark.png', 'logo/mark-body.png', 'logo/mark-head.png', 'logo/wordmark.png', 'logo/kkb-mark.webp', 'art/band.webp', 'art/march.webp', 'art/balance.webp', 'art/lunge.webp', 'art/pro-tablet.webp', 'fonts/Prompt-Regular-thai.woff2', 'fonts/Prompt-Medium-thai.woff2', 'fonts/Prompt-SemiBold-thai.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('movewell-app-') && k !== APP_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const LONG_LIVED = /cdn\.jsdelivr\.net|www\.gstatic\.com|storage\.googleapis\.com|fonts\.(googleapis|gstatic)\.com/;

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (LONG_LIVED.test(url.hostname)) {
    e.respondWith(caches.open(CDN_CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(APP_CACHE);
    try {
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    } catch {
      return (await c.match(req)) ?? (req.mode === 'navigate' ? c.match('index.html') : Response.error());
    }
  })());
});

// Tapping a daily reminder opens MoveWell (or brings it to the front).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = all.find((c) => c.url.startsWith(self.registration.scope));
    if (open) return open.focus();
    return self.clients.openWindow(self.registration.scope);
  })());
});
