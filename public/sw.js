const offlineCachePrefix = "finesheet-offline-";
const offlineCache = `${offlineCachePrefix}v1`;
const offlinePage = "/offline.html";

self.addEventListener("install", (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(offlineCache);
        await cache.add(new Request(offlinePage, { cache: "reload", credentials: "omit" }));
        await self.skipWaiting();
    })());
});

self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames
            .filter((name) => name.startsWith(offlineCachePrefix) && name !== offlineCache)
            .map((name) => caches.delete(name)));
        await self.clients.claim();
    })());
});

self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET" || request.mode !== "navigate" || new URL(request.url).origin !== self.location.origin) {
        return;
    }

    // Keep application pages and authenticated data on the network.
    event.respondWith(fetch(request).catch(async (networkError) => {
        const fallback = await caches.match(offlinePage, { cacheName: offlineCache });
        if (fallback) {
            return fallback;
        }
        throw networkError;
    }));
});
