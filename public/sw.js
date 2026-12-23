// 빌드할 때 vite.config.ts가 앱 파일 목록을 채운다.
const FILES = [];
const CACHE = "scanner";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const keep = FILES.map((file) => new URL(file, location.href).href);
      for (const request of await cache.keys())
        // wasm과 모델은 처음 스캔할 때 저장한 것이라 남긴다.
        if (!keep.includes(request.url) && !/\/(litert|models)\//.test(request.url)) await cache.delete(request);
      await self.clients.claim();
    })(),
  );
});

// 새 배포가 바로 보이도록 네트워크를 먼저 쓰고, 끊겼을 때만 저장본을 쓴다.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response.status === 200) event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
        return response;
      } catch (error) {
        const saved = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
        if (saved) return saved;
        throw error;
      }
    })(),
  );
});
