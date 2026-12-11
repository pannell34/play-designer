// Play Designer works offline. Each file is fetched fresh when there's a
// connection (so updates arrive), and the saved copy is used when there isn't.
// Bump CACHE on every release.
const CACHE = 'plays-v1';
const ASSETS = ['./', 'index.html', 'styles.css', 'court.js', 'video.js', 'app.js', 'vendor/mp4-muxer.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('plays-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const net = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    });
    // On a weak signal, use the saved copy after 4 seconds (the download keeps going for next time).
    const first = await Promise.race([net.catch(() => null), new Promise((r) => setTimeout(r, 4000, 'slow'))]);
    if (first && first !== 'slow') return first;
    const saved = await cache.match(e.request, { ignoreSearch: true });
    return saved || net;
  }));
});
