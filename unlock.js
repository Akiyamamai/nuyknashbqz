const LOCK = {"build":"51911e50d3e9","salt":"moEHR03CsICAcmNpNtRSRg==","iv":"nXruYJjCS/jtIV2r","rounds":1000000,"size":884213};
const BOX_CACHE = 'nuyknashbqz-box-' + LOCK.build;
const MORE_CACHE = 'nuyknashbqz-more';
const PARTS = './__parts';
const READY = './__ready';

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function keyFrom(password) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(LOCK.salt), iterations: LOCK.rounds },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
}
function keyStore(what, key) {
  return new Promise((done, fail) => {
    const open = indexedDB.open('nuyknashbqz-login', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const t = open.result.transaction('keys', what === 'get' ? 'readonly' : 'readwrite');
      const s = t.objectStore('keys');
      const r = what === 'put' ? s.put(key, 'key') : what === 'get' ? s.get('key') : s.delete('key');
      t.oncomplete = () => {
        open.result.close();
        done(r.result);
      };
      t.onerror = () => fail(t.error);
    };
  });
}

const isOpen = async () => !!(await (await caches.open(BOX_CACHE)).match(READY));
async function openFile(url, total, iv, key, onProgress = () => {}) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('not here: ' + res.status);
  const locked = new Uint8Array(total);
  let got = 0;
  for (const reader = res.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > total) throw new Error('wrong size');
    locked.set(value, got);
    got += value.length;
    onProgress(got / total);
  }
  if (got !== total) throw new Error('cut short');
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, key, locked);
  } catch {
    throw Object.assign(new Error('wrong key'), { name: 'WrongKey' });
  }
  plain = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const headSize = new DataView(plain).getUint32(0);
  return { plain, headSize, head: JSON.parse(new TextDecoder().decode(new Uint8Array(plain, 4, headSize))) };
}
async function keepFiles({ plain, headSize, head }, cache, prefix) {
  let at = 4 + headSize;
  const puts = [];
  for (const f of head.files) {
    const body = plain.slice(at, at + f.size);
    at += f.size;
    puts.push(cache.put(prefix + f.path, new Response(body, { headers: { 'Content-Type': f.type, 'Content-Length': String(f.size) } })));
  }
  await Promise.all(puts);
}
async function openAll(key, onProgress) {
  const start = await openFile('./data.bin?' + LOCK.build, LOCK.size, LOCK.iv, key, onProgress);
  const cache = await caches.open(BOX_CACHE);
  await keepFiles(start, cache, './');
  await cache.put(PARTS, new Response(JSON.stringify(start.head.parts)));
  await cache.put(READY, new Response('ok'));
}
