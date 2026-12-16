// Service worker for the OnSong Viewer — enables offline use after the first online visit.
// Two strategies:
//  - GitHub data (api.github.com, raw.githubusercontent.com): network-FIRST. Band lists, song files,
//    and setlists.json must always reflect what's actually on GitHub when online — only fall back to
//    a cached copy if there's truly no network at all.
//  - Everything else (the page shell, fonts, etc.): cache-first, for fast/offline-safe loading, with
//    the cache silently refreshed in the background whenever online.

const CACHE_NAME = 'onsong-viewer-v4';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = event.request.url;
  const isGithubData = url.includes('api.github.com') || url.includes('raw.githubusercontent.com');

  if (isGithubData) {
    // The app adds a cache-busting ?_=timestamp to these requests, so cache under the URL WITHOUT
    // the query string — otherwise every fetch would be a new cache entry and offline lookups would miss.
    const key = new Request(url.split('?')[0]);
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(key, clone));
          }
          return response;
        })
        .catch(() => caches.match(key)) // offline — fall back to last-known cached copy
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        const networkFetch = fetch(event.request)
          .then((response) => {
            if (response && response.status === 200) {
              cache.put(event.request, response.clone());
            }
            return response;
          })
          .catch(() => cached); // offline — fall back to whatever we have cached
        // Serve cached instantly if we have it (fast + works offline); otherwise wait on network.
        return cached || networkFetch;
      })
    )
  );
});
