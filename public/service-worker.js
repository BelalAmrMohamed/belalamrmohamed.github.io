const CACHE_VERSION = "v49";
const CACHE_NAME = `belal-portfolio-cache-${CACHE_VERSION}`;
const OFFLINE_URL = "/offline";

// Keep precache minimal: only the core app shell needed for the landing page
// and offline fallback. Everything else is cached lazily on first request.
const filesToCache = [
  "/",
  "/offline",
  "site.webmanifest",
  "favicon-32x32.png",
  "images/icons/icon-192x192.png",
  "js/site-config.js",
  "images/about-photo.webp",
];

function shouldCacheResponse(request, response) {
  if (!response || response.status !== 200 || response.type !== "basic") return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/")) return false;
  return true;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(filesToCache.map((url) => cache.add(url))),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keyList) =>
      Promise.all(
        keyList.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return undefined;
        }),
      ),
    ),
  );
  self.clients.claim();
});

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/dist/") ||
    pathname.startsWith("/js/vendor/") ||
    pathname.startsWith("/images/icons/") ||
    /\.(?:woff2?|webp|png|jpe?g|svg|ico)$/i.test(pathname)
  );
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/")) return;

  // Cache-first for versioned vendor libraries, icons, fonts, and images
  // to avoid unnecessary CDN requests on repeat visits.
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          return fetch(event.request).then((networkResponse) => {
            if (shouldCacheResponse(event.request, networkResponse)) {
              cache.put(event.request, networkResponse.clone()).catch(() => {});
            }
            return networkResponse;
          });
        }),
      ),
    );
    return;
  }

  // Network-first for HTML pages, CSS, and app JS
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (shouldCacheResponse(event.request, networkResponse)) {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return networkResponse;
      })
      .catch(() =>
        caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (event.request.mode === "navigate") return caches.match(OFFLINE_URL);
          return undefined;
        }),
      ),
  );
});
