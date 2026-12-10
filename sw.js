/* Cotejo — funcionamiento sin conexión. Copyright (C) 2026 Luis Miguel Cancio Cordero. AGPL-3.0 */
const CACHE = 'cotejo-0.2.0';
const SHELL = ['./', './index.html', './engine.js', './app.js', './i18n.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Las consultas a fuentes (OpenAlex, Wikipedia, Crossref) nunca se guardan: siempre frescas.
  if (u.origin !== location.origin && u.hostname !== 'cdnjs.cloudflare.com') return;
  e.respondWith(caches.match(e.request).then((hit) => {
    const net = fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; });
    return hit ? (net.catch(() => hit), hit) : net;
  }));
});
