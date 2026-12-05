/* =========================================================================
 * Bean Machine — service worker (v2)
 *
 * Network-first for the app shell: a deploy is picked up on the very next
 * load, so players never sit on a stale game after a release. Only genuine
 * network failures fall back to the cached shell (offline play). Asset cache
 * stores static files only — a stale asset inside a fresh shell can never
 * happen because every deploy writes a brand-new cache.
 *
 * Update flow: `registration.waiting` → main.js shows an update toast →
 * the user taps it → SKIP_WAITING → controllerchange → auto reload. No
 * stuck-stale-cache states: reload is idempotent and guarded.
 * ========================================================================= */

const VERSION = 'bean-machine-v2';
const SHELL_CACHE = `${VERSION}-shell`;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/main.js',
  './js/game.js',
  './js/engine.js',
  './js/ai.js',
  './js/render.js',
  './js/input.js',
  './js/audio.js',
  './js/net.js',
  './js/portraits.js',
  './vendor/peerjs.min.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL_CACHE)
      .then((c) => c.addAll(ASSETS))
      .catch(() => undefined), // individual failures tolerated; runtime fills in
  );
  // never auto-activate a waiting worker (see update flow above)
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

/** App shell: network-first, cache fallback (the offline guarantee). */
async function shell(request) {
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(request, res.clone()).catch(() => undefined);
      return res;
    }
    return (await caches.match(request)) || Response.error();
  } catch {
    const cached = await caches.match(request);
    return cached || (request.mode === 'navigate'
      ? caches.match('./index.html')
      : Response.error());
  }
}

/** Static assets: cache-first (immutable hashed deploys never exist here —
 *  version bump above rotates the whole asset cache, so this stays safe). */
async function asset(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(request, res.clone()).catch(() => undefined);
    }
    return res;
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const isShell = e.request.mode === 'navigate' ||
    url.pathname.endsWith('.html') || url.pathname === '/' ||
    url.pathname.endsWith('.js') || url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.webmanifest');
  e.respondWith(isShell ? shell(e.request) : asset(e.request));
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
