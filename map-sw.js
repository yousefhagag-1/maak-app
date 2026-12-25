/* global self, caches, fetch, URL, Response */
/*
 * Keeps the street map on the phone: the map's tiles, fonts and style are
 * saved the first time they are fetched, so the next visit shows the map at
 * once, even on a weak connection. Nothing else passes through here.
 */
const CACHE = 'maak-map-v1';
const MAP_HOSTS = ['tiles.openfreemap.org', 'tile.openstreetmap.org'];
const MAX_ENTRIES = 3000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('maak-map-') && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** Drops the oldest saved pieces once there are too many. */
async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_ENTRIES) return;
  await Promise.all(keys.slice(0, keys.length - MAX_ENTRIES).map((k) => cache.delete(k)));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (!MAP_HOSTS.includes(url.hostname)) return;
  // The style can change: show the saved one and refresh it behind. Tiles,
  // fonts and pictures don't change at the same address: the saved one is enough.
  const isStyle = url.pathname.startsWith('/styles/');
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const saved = await cache.match(req);
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok) {
            void cache.put(req, res.clone()).then(() => trim(cache));
          }
          return res;
        })
        .catch(() => saved ?? Response.error());
      if (saved) {
        if (isStyle) e.waitUntil(fresh);
        return saved;
      }
      return fresh;
    }),
  );
});
