// Service worker: keeps the app itself on the phone, plus the map tiles you've looked at.
// The trip files are looked after by js/data.js, which checks them before it replaces the saved copy.
// Bump VERSION whenever you change code or CSS, so phones pick up the new version. It's the only place it's written.
const VERSION = 'v2.3.0';
const SHELL = `shell-${VERSION}`;
const TILES = 'tiles';
const MAX_TILES = 2500; // ~40-60 MB at most

// Everything the app needs offline. A file missing here breaks offline use; tools/validate.ps1 checks the list.
const SHELL_FILES = [
  './', './manifest.webmanifest', './css/app.css', './icons/icon-192.png',
  './js/app.js', './js/state.js', './js/data.js', './js/back.js', './js/trip.js', './js/geo.js', './js/prayer.js',
  './js/ui.js', './js/overpass.js', './js/live.js',
  './js/views/today.js', './js/views/must.js', './js/views/near.js', './js/views/halal.js', './js/views/prayer.js', './js/views/journey.js',
  './vendor/leaflet.js', './vendor/leaflet.css',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    // 'no-cache' asks the server whether each file changed, so only changed ones are downloaded again.
    await shell.addAll(SHELL_FILES.map(u => new Request(u, { cache: 'no-cache' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('shell-') && key !== SHELL) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.hostname === 'tile.openstreetmap.org') event.respondWith(tile(req));
  else if (url.origin === self.location.origin && !url.pathname.includes('/data/')) event.respondWith(shellFile(req, url));
});

/** The app's own files: from the phone, else from the web. */
async function shellFile(req, url) {
  const shell = await caches.open(SHELL);
  const hit = await shell.match(url.pathname.endsWith('/index.html') ? './' : req, { ignoreSearch: true });
  return hit || fetch(req);
}

/** Map tiles: from the phone if you've seen them before. Only viewed tiles are stored (no bulk download, per OSM policy). */
async function tile(req) {
  const cache = await caches.open(TILES);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    if (stored++ % 50 === 0) trimTiles(cache); // counting thousands of tiles is slow, so not for every one
  }
  return res;
}

let stored = 0;
async function trimTiles(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]); // oldest first
}
