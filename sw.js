// ============================================================================
// ChemScan — service worker
// ----------------------------------------------------------------------------
// Makes the app installable and lets it open (mostly) offline after the
// first visit. Only handles ChemScan's OWN files (HTML/CSS/JS/img/
// manifest) — it deliberately does NOT intercept or cache requests to the
// TensorFlow.js/MobileNet CDN scripts (used by the real object-detection
// feature) or the Google Fonts stylesheet. Those are large, version-pinned,
// third-party resources; leaving them alone and letting the browser's own
// HTTP cache handle them avoids bloating this service worker's cache and
// avoids any CORS complications with caching opaque cross-origin responses.
// Practical effect: the core ChemScan UI (tabs, simulated scan, molecule
// structures, quiz, bond-formation chain) works fully offline after the
// first visit. Only the "📸 real camera + AI object detection" feature
// needs a live connection (to fetch the ML model) the first time it's used.
// ============================================================================

// Bump this version string any time the cached files change — it's what
// forces old clients to pick up the new files instead of serving stale
// cached copies forever.
const CACHE_NAME = 'chemscan-v3';

// Every same-origin file the app needs to render and run with no network.
const CORE_ASSETS = [
  './',
  './index.html',
  './login.html',
  './register.html',
  './style.css',
  './script.js',
  './manifest.json',
  './img/icon-192.png',
  './img/icon-512.png',
  './img/icon-maskable-512.png',
];

// On install: download and cache every core asset up front, so the very
// first "Add to Home Screen" already has everything it needs offline.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  // Activate this new service worker immediately instead of waiting for
  // every open tab to close first — fine here since CORE_ASSETS is small
  // and a version bump should take effect quickly.
  self.skipWaiting();
});

// On activate: delete any cache from a PREVIOUS version of this service
// worker (i.e. anything named "chemscan-*" that isn't today's CACHE_NAME),
// so old cached files never linger and get served by mistake.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => name.startsWith('chemscan-') && name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

// On fetch: only handle same-origin GET requests — everything else (the
// TFJS/MobileNet CDN scripts, Google Fonts, any POST/etc.) is left
// untouched and goes straight to the network as normal.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) {
    return; // not our concern — let the browser handle it normally
  }

  // Cache-first: serve instantly from cache if we have it (this is what
  // makes the app open offline), but still fetch a fresh copy in the
  // background and update the cache for next time ("stale-while-revalidate").
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => cached); // offline and not cached: nothing more we can do
      return cached || networkFetch;
    })
  );
});