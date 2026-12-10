/* Cotejo — funcionamiento sin conexión. Copyright (C) 2026 Luis Miguel Cancio Cordero. AGPL-3.0 */
const CACHE = 'cotejo-0.2.3';
const SHELL = ['./', './index.html', './engine.js', './i18n.js', './app.js', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const save = (req, r) => { if (r && r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; };
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  // Archivos de la app: primero la red (siempre la última versión); sin conexión, la copia guardada.
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => save(e.request, r)).catch(() => caches.match(e.request, { ignoreSearch: true }).then((h) => h || caches.match('./index.html'))));
    return;
  }
  // Librerías y tipografía: la copia guardada primero (no cambian).
  if (u.hostname === 'cdnjs.cloudflare.com' || u.hostname.endsWith('fonts.gstatic.com') || u.hostname === 'fonts.googleapis.com') {
    e.respondWith(caches.match(e.request).then((h) => h || fetch(e.request).then((r) => save(e.request, r))));
  }
  // Consultas a fuentes (OpenAlex, DOAJ, Wikipedia, Crossref): nunca se guardan.
});
