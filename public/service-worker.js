const CACHE_VERSION = "v47";
const CACHE_NAME = `belal-portfolio-cache-${CACHE_VERSION}`;
const OFFLINE_URL = "/offline";

const filesToCache = [
  "/",
  "/offline",
  "/websites",
  "/apps-tools",
  "/graphic-designs",
  "/videos",
  "/ui-components",
  "/work-detail",
  "/component-view",
  "site.webmanifest",
  "android-chrome-192x192.png",
  "android-chrome-512x512.png",
  "apple-touch-icon.png",
  "favicon.png",
  "favicon-16x16.png",
  "favicon-32x32.png",
  "Belal_Amr_Mohamed_CV.pdf",

  // css
  "css/styles.css",
  "css/site-header.css",
  "css/vendor.css",
  "css/category-pages.css",
  "/src/components/ai-agent/ai-agent.css",
  "/src/components/notifications/notifications.css",

  // js
  "js/main.js",
  "js/home-motion.js",
  "js/vendor/gsap-3.15.1.min.js",
  "js/vendor/ScrollTrigger-3.15.1.min.js",
  "js/vendor/lenis-1.3.32.min.js",
  "js/vendor/lenis-1.3.32.css",
  "js/plugins.js",
  "js/site-config.js",
  "js/portfolio.js",
  "js/site/nav.js",
  "js/site/portfolio-repo.js",
  "js/site/shell.js",
  "js/site/category-page.js",
  "js/site/preview-dialog.js",
  "js/site/work-render.js",
  "js/site/work-facts.js",
  "js/site/icons.js",
  "js/site/ratios.js",
  "js/testimonials.js",
  "js/site/graphics-page.js",
  "js/site/asset-model.js",
  "js/site/cover-media.js",
  "js/site/videos-page.js",
  "js/site/components-page.js",
  "js/site/live-frame.js",
  "js/site/component-export.js",
  "js/site/showcase.js",
  "js/site/component-model.js",
  "js/site/component-view.js",
  "js/site/item-path.js",
  "js/site/i18n.js",
  "js/site/detail-page.js",
  "js/ai-agent-bootstrap.js",

  // images & icons
  "images/about-photo.webp",
  "images/about-photo@2x.webp",
  "images/icons/icon-72x72.png",
  "images/icons/icon-96x96.png",
  "images/icons/icon-128x128.png",
  "images/icons/icon-192x192.png",
  "images/icons/icon-384x384.png",
  "images/icons/icon-512x512.png",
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

  // Stale-while-revalidate for versioned vendor libraries, icons, and images
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(event.request).then((cachedResponse) => {
          const networkFetch = fetch(event.request)
            .then((networkResponse) => {
              if (shouldCacheResponse(event.request, networkResponse)) {
                cache.put(event.request, networkResponse.clone()).catch(() => {});
              }
              return networkResponse;
            })
            .catch(() => cachedResponse);
          return cachedResponse || networkFetch;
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
