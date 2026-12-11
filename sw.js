// Service worker: offline shell + data, and a capped cache of map tiles you've viewed.
// Bump VERSION whenever you change code/CSS so phones pick up the new version.
const VERSION = 'v2.1.0';
const SHELL = `shell-${VERSION}`;
const DATA = 'data';      // not versioned: data survives app updates
const TILES = 'tiles';
const MAX_TILES = 2500;   // ~40-60 MB at most

const SHELL_FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/trip.js', './js/geo.js', './js/prayer.js', './js/overpass.js', './js/ui.js',
  './js/views/today.js', './js/views/must.js', './js/views/near.js', './js/views/halal.js', './js/views/prayer.js',
  './js/views/journey.js',
  './vendor/leaflet.js', './vendor/leaflet.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await shell.addAll(SHELL_FILES.map(u => new Request(u, { cache: 'reload' })));
    // Pre-cache all trip data: the itinerary, every city file it lists, and help.json (phrases, emergency numbers).
    const data = await caches.open(DATA);
    const res = await fetch('./data/itinerary.json', { cache: 'reload' });
    await data.put('./data/itinerary.json', res.clone());
    const itin = await res.json();
    const files = [...itin.stops.filter(s => s.places).map(s => './' + s.places), './data/help.json'];
    await Promise.all(files.map(async f => {
      const r = await fetch(f, { cache: 'reload' });
      if (r.ok) await data.put(f, r);
    }));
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
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Map tiles: cache-first; only tiles actually viewed get stored (no bulk prefetch, per OSM policy).
  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(tile(req));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Trip data: network-first so edits on GitHub reach the phone; fall back to cache offline.
  if (url.pathname.includes('/data/') && url.pathname.endsWith('.json')) {
    event.respondWith((async () => {
      const cache = await caches.open(DATA);
      const key = '.' + url.pathname.slice(url.pathname.indexOf('/data/'));
      try {
        const fresh = await fetch(req, { cache: 'no-cache' });
        if (fresh.ok) await cache.put(key, fresh.clone());
        return fresh;
      } catch {
        return (await cache.match(key)) || Response.error();
      }
    })());
    return;
  }

  // App shell: cache-first (fast + offline), network as fallback.
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      return await fetch(req);
    } catch {
      if (req.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    }
  })());
});

async function tile(req) {
  const cache = await caches.open(TILES);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok) {
      await cache.put(req, res.clone());
      trimTiles(cache);
    }
    return res;
  } catch {
    return Response.error();
  }
}

let trimming = false;
async function trimTiles(cache) {
  if (trimming) return;
  trimming = true;
  try {
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
  } finally { trimming = false; }
}
