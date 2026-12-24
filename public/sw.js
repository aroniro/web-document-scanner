// 빌드할 때 vite.config.ts가 앱 파일 목록을 채운다.
const FILES = [];
const CACHE = "scanner";
const BIG = "scanner-big";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("scanner-big") && name !== BIG) await caches.delete(name);
      const cache = await caches.open(CACHE);
      const keep = FILES.map((file) => new URL(file, location.href).href);
      for (const request of await cache.keys())
        if (!keep.includes(request.url)) await cache.delete(request);
      await self.clients.claim();
    })(),
  );
});

// 크고 잘 바뀌지 않는 wasm과 모델은 저장본을 먼저 쓴다.
async function cached(event) {
  const cache = await caches.open(BIG);
  const saved = await cache.match(event.request, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(event.request);
  if (response.status === 200) event.waitUntil(cache.put(event.request, response.clone()).catch(() => {}));
  return response;
}

// 나머지는 새 배포가 바로 보이도록 네트워크를 먼저 쓰고, 끊겼을 때만 저장본을 쓴다.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  if (/\/(litert|models)\//.test(request.url)) return event.respondWith(cached(event));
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
