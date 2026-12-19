const CACHE_NAME = "sdl-cache-v14";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./face.js",
  "./voice.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = event.request.url;

  // Never cache POST requests, Google Drive Apps Script, or Gemini API calls
  if (
    event.request.method !== "GET" ||
    url.includes("https://google.com") ||
    url.includes("https://googleusercontent.com") ||
    url.includes("https://googleapis.com")
  ) {
    return;
  }

  // Cache face-api models from jsDelivr once downloaded so face scanning is instant
  if (url.includes("cdn.jsdelivr.net/npm/@vladmandic/face-api")) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return res;
        });
      })
    );
    return;
  }

  // Network-first for app HTML/JS files so GitHub updates appear immediately
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
