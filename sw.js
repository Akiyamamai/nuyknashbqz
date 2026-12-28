importScripts('./unlock.js?ea948fd5f109');
const DOOR_CACHE = 'nuyknashbqz-door-ea948fd5f109';
const DOOR = ['./', './unlock.js?ea948fd5f109'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const door = await caches.open(DOOR_CACHE);
      await door.addAll(DOOR.map((f) => new Request(f, { cache: 'reload' })));
      const key = await keyStore('get');
      if (key && !(await isOpen())) {
        try {
          await openAll(key);
        } catch (e) {
          if (e.name !== 'WrongKey') throw e;
          await keyStore('delete');
        }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((k) => k.startsWith('nuyknashbqz-') && k !== DOOR_CACHE && k !== BOX_CACHE);
      await Promise.all(old.map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(answer(request));
});

async function answer(request) {
  if (await isOpen()) {
    const box = await caches.open(BOX_CACHE);
    const saved = request.mode === 'navigate' ? await box.match('./index.html') : await box.match(request, { ignoreSearch: true });
    if (saved) return saved;
  }
  const door = await caches.open(DOOR_CACHE);
  return (request.mode === 'navigate' ? await door.match('./') : await door.match(request)) ?? fetch(request);
}
