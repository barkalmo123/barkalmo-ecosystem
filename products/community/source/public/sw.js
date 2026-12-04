const CACHE_NAME = 'barkalmo-community-shell-v10';
const APP_SHELL = ['/digital/community/', '/digital/community/manifest.webmanifest', '/digital/community/icon.svg'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('barkalmo-community-shell-') && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  // Never cache authenticated API responses, chat history, uploads or Socket.IO traffic.
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/') ||\n      url.pathname.startsWith('/digital/community/api/') || url.pathname.startsWith('/digital/community/socket.io/')) return;

  // Keep the application shell available offline. Dynamic community data remains online-only.
  if (request.mode === 'navigate' || APP_SHELL.includes(url.pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request.mode === 'navigate' ? '/' : request, response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(request)) || (await cache.match('/')) || Response.error();
      }
    })());
  }
});
