importScripts('./unlock.js?51911e50d3e9');
const DOOR_CACHE = 'nuyknashbqz-door-51911e50d3e9';
const DOOR = ['./', './unlock.js?51911e50d3e9'];

const partList = async () => {
  const saved = await (await caches.open(BOX_CACHE)).match(PARTS);
  return saved ? saved.json() : [];
};
const partHome = (p) => './__part/' + p.id + '/';
const fetching = new Map();
function getPart(p) {
  let job = fetching.get(p.id);
  if (!job) {
    job = (async () => {
      const more = await caches.open(MORE_CACHE);
      if (await more.match(partHome(p) + READY)) return;
      const key = await keyStore('get');
      if (!key) throw new Error('no key');
      await keepFiles(await openFile('./p-' + p.id + '.bin', p.size, p.iv, key), more, partHome(p));
      await more.put(partHome(p) + READY, new Response('ok'));
    })().finally(() => fetching.delete(p.id));
    fetching.set(p.id, job);
  }
  return job;
}
let following = null;
function getTheRest() {
  following ??= (async () => {
    const parts = await partList();
    for (const p of parts) await getPart(p);
    const more = await caches.open(MORE_CACHE);
    const homes = parts.map((p) => new URL(partHome(p), self.location.href).href);
    for (const r of parts.length ? await more.keys() : []) if (!homes.some((h) => r.url.startsWith(h))) await more.delete(r);
  })()
    .catch((e) => console.warn(e))
    .finally(() => (following = null));
  return following;
}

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
      const old = (await caches.keys()).filter((k) => k.startsWith('nuyknashbqz-') && k !== DOOR_CACHE && k !== BOX_CACHE && k !== MORE_CACHE);
      await Promise.all(old.map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(answer(request));
  if (request.mode === 'navigate') event.waitUntil(getTheRest());
});

async function answer(request) {
  if (await isOpen()) {
    const box = await caches.open(BOX_CACHE);
    const saved = request.mode === 'navigate' ? await box.match('./index.html') : await box.match(request, { ignoreSearch: true });
    if (saved) return saved;
    const path = decodeURIComponent(new URL(request.url).pathname.slice(new URL('./', self.location.href).pathname.length));
    const part = (await partList()).find((p) => p.paths.includes(path));
    if (part) {
      try {
        await getPart(part);
      } catch (e) {
        console.warn(e);
        return Response.error();
      }
      const found = await (await caches.open(MORE_CACHE)).match(partHome(part) + path);
      if (found) return found;
    }
  }
  const door = await caches.open(DOOR_CACHE);
  return (request.mode === 'navigate' ? await door.match('./') : await door.match(request)) ?? fetch(request);
}
