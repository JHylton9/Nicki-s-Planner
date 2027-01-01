// Keeps a copy of the site's own files so the planner opens without a connection. Plans are never stored here:
// they live in the device copy (src/data/cache.ts). vite.config.ts fills in the two constants and writes /sw.js.
const CACHE = `planner-${__VERSION__}`;
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('planner-') && k !== CACHE).map((k) => caches.delete(k)))));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  // Pages come from the network so a new version shows at once; a slow or missing connection falls back to the copy.
  if (request.mode === 'navigate') e.respondWith(newest(request));
  // The files are the same for everyone, but some servers say they vary by origin, which would hide the copy.
  else e.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit ?? (request.url.includes('/assets/') ? keep(e) : fetch(request))));
});

/** Full-size backgrounds are not fetched ahead of time, but one that has been seen stays. */
async function keep(e) {
  const answer = await fetch(e.request);
  if (answer.ok) {
    const copy = answer.clone();
    e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
  }
  return answer;
}

async function newest(request) {
  const copy = await caches.match('/', { ignoreVary: true });
  if (!copy) return fetch(request);
  const slow = new Promise((resolve) => setTimeout(resolve, 3000, copy));
  return Promise.race([fetch(request).catch(() => copy), slow]);
}
