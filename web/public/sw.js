// Shows the daily notification, and keeps the app working offline.
const CACHE = 'utter-v1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.add('/'))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const { request: r } = e;
  const url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin || r.headers.has('range') || url.pathname === '/sw.js') return;
  const keep = (res, key = r) => { if (res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); } return res; };
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then((res) => keep(res, '/')).catch(() => caches.match('/')));
  } else {
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => keep(res))));
  }
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* show the default text */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Your word is here', {
    body: d.body || 'Tap to see today’s word.', icon: '/icon-192.png', badge: '/badge.png', tag: 'daily-word', data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, location.origin).href;
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!open) return self.clients.openWindow(url);
    open.postMessage({ open: url });
    return open.focus();
  })());
});
