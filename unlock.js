const LOCK = {"build":"8aca4fc282cb","salt":"moEHR03CsICAcmNpNtRSRg==","iv":"bGPTTsPyVcsP+xnD","rounds":1000000,"size":9660559};
const BOX_CACHE = 'nuyknashbqz-box-' + LOCK.build;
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
async function openAll(key, onProgress = () => {}) {
  const res = await fetch('./data.bin?' + LOCK.build, { cache: 'no-store' });
  if (!res.ok) throw new Error('data.bin: ' + res.status);
  const total = LOCK.size;
  const locked = new Uint8Array(total);
  let got = 0;
  for (const reader = res.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > total) throw new Error('data.bin: wrong size');
    locked.set(value, got);
    got += value.length;
    onProgress(got / total);
  }
  if (got !== total) throw new Error('data.bin: cut short');
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(LOCK.iv) }, key, locked);
  } catch {
    throw Object.assign(new Error('wrong key'), { name: 'WrongKey' });
  }
  const headSize = new DataView(plain).getUint32(0);
  const files = JSON.parse(new TextDecoder().decode(new Uint8Array(plain, 4, headSize)));
  const cache = await caches.open(BOX_CACHE);
  let at = 4 + headSize;
  const puts = [];
  for (const f of files) {
    const body = plain.slice(at, at + f.size);
    at += f.size;
    puts.push(cache.put('./' + f.path, new Response(body, { headers: { 'Content-Type': f.type, 'Content-Length': String(f.size) } })));
  }
  await Promise.all(puts);
  await cache.put(READY, new Response('ok'));
}
