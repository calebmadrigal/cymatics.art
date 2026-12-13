// Only the clean app shell and installation assets are cached. Shared settings
// stay in the current URL, and separately saved HTML files keep their own state.
const scope = self.registration.scope;
const scopedURL = path => new URL(path, scope).href;
const cachePrefix = `cymatics-art-pwa:${scope}:`;
const cacheName = `${cachePrefix}__BUILD_REVISION__`;
const appShell = scopedURL('index.html');
const appPages = new Set([scope, appShell, scopedURL('Cymatics.art.html'), scopedURL('Cymatics.art')]);
const installAssets = new Set([
    appShell,
    scopedURL('manifest.webmanifest'),
    scopedURL('android-chrome-192x192.png'),
    scopedURL('android-chrome-512x512.png'),
    scopedURL('apple-touch-icon.png'),
]);

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(cacheName);
        await cache.addAll([...installAssets].map(url => new Request(url, { cache: 'reload' })));
        // Everything needed by an open app is inline; activation needs no reload.
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName).map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});

async function loadApp(request) {
    try {
        const response = await fetch(request);
        if (response.status < 500) return response;
        const offline = await (await caches.open(cacheName)).match(appShell);
        return offline || response;
    } catch (error) {
        const offline = await (await caches.open(cacheName)).match(appShell);
        if (offline) return offline;
        throw error;
    }
}

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    url.search = '';
    if (request.mode === 'navigate' && appPages.has(url.href)) {
        event.respondWith(loadApp(request));
    } else if (installAssets.has(url.href)) {
        event.respondWith((async () => {
            const cache = await caches.open(cacheName);
            return (await cache.match(url.href)) || fetch(request);
        })());
    }
});
