/**
 * QuizSpark Service Worker — offline support for the web app, audio assets,
 * and previously loaded / pre-warmed quizzes.
 */

const STATIC_CACHE = "quizspark-static-v1";
const RUNTIME_CACHE = "quizspark-runtime-v1";

const PRECACHE_URLS = [
  "/quizspark-logo.png",
  "/favicon.png",
  "/manifest.webmanifest",
  "/sounds/correct.m4a",
  "/sounds/wrong.m4a",
  "/sounds/pop.m4a",
  "/sounds/score.m4a",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "CLEAR_USER_CACHE") {
    event.waitUntil(caches.delete(RUNTIME_CACHE));
    return;
  }

  if (data.type === "WARM_OFFLINE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(RUNTIME_CACHE);
        for (const rawUrl of data.urls.slice(0, 60)) {
          if (typeof rawUrl !== "string") continue;
          try {
            const res = await fetch(rawUrl, { credentials: "same-origin" });
            if (res && res.ok && res.type === "basic") {
              await cache.put(rawUrl, res.clone());
            }
          } catch {
            /* ignore offline/transient fetch failures while warming */
          }
        }
      })(),
    );
  }
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/sounds/") ||
    pathname === "/quizspark-logo.png" ||
    pathname === "/favicon.png" ||
    pathname === "/favicon.ico" ||
    pathname === "/manifest.webmanifest"
  );
}

function isCacheableRuntimeRequest(request, url) {
  if (request.mode === "navigate") return true;
  if (url.pathname.endsWith(".data")) return true;
  if (
    url.pathname === "/api/quizzes" ||
    url.pathname === "/api/bank" ||
    url.pathname === "/api/sessions"
  ) {
    return true;
  }
  return false;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache authentication, live party rooms, or WebSocket upgrade routes
  if (
    url.pathname.startsWith("/api/auth/") ||
    url.pathname.startsWith("/api/rooms/") ||
    url.pathname.startsWith("/join") ||
    url.pathname.endsWith("/ws")
  ) {
    return;
  }

  // Immutable hashed bundles & media assets: Cache-First
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) cache.put(request, fresh.clone());
          return fresh;
        } catch {
          return new Response("Offline asset unavailable", { status: 503 });
        }
      }),
    );
    return;
  }

  // Pages, React Router .data loaders, and read-only quiz APIs: Network-First with Cache Fallback
  if (isCacheableRuntimeRequest(request, url)) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok && fresh.type === "basic") {
            cache.put(request, fresh.clone());
          }
          return fresh;
        } catch {
          const exact = await cache.match(request);
          if (exact) return exact;
          // Try matching without query parameters (e.g. ?session=...) so play pages still open offline
          const withoutSearch = await cache.match(url.pathname);
          if (withoutSearch) return withoutSearch;
          if (request.mode === "navigate") {
            const home = await cache.match("/");
            if (home) return home;
          }
          return new Response("You are offline and this page has not been cached yet.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      }),
    );
  }
});
