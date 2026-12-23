/* Offline support. The two marked values are filled in by the build. */
const CACHE = 'glimbeam-__VERSION__';
const FILES = ['__FILES__'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('glimbeam-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // cloud and ads always go to the network
  // The stored page always matches the stored scripts, and it opens at once on a bad connection.
  // A new version is fetched in the background and shows the next time the game is opened.
  const home = new URL('./', self.registration.scope).pathname;
  if (e.request.mode === 'navigate' && (u.pathname === home || u.pathname === `${home}index.html`)) {
    e.respondWith(caches.match('./').then((hit) => hit || fetch(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
