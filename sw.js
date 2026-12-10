// @ts-check
// Offline cache worker. Bump CACHE on every deploy so clients drop the old files; tests/deploy.test.js
// checks that ASSETS lists exactly the deploy set (sw.js itself is not cached). The install step
// bypasses the HTTP cache ('reload'): the host lets files sit there for 10 minutes, so a plain fetch
// right after a deploy could precache the previous version.

const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

const CACHE = 'cc-v8';

const ASSETS = [
  './',
  './css/base.css',
  './css/components.css',
  './css/layout.css',
  './css/reset.css',
  './css/tokens.css',
  './css/triangle.css',
  './css/utilities.css',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/icon.svg',
  './index.html',
  './js/core/angle.js',
  './js/core/evaluate.js',
  './js/core/format.js',
  './js/core/fraction.js',
  './js/core/parser.js',
  './js/core/quantity.js',
  './js/core/tokens.js',
  './js/core/triangle-entry.js',
  './js/core/triangle.js',
  './js/core/types.js',
  './js/core/units.js',
  './js/state/actions.js',
  './js/state/reducer.js',
  './js/state/storage.js',
  './js/state/store.js',
  './js/ui/app.js',
  './js/ui/convert.js',
  './js/ui/display.js',
  './js/ui/dom.js',
  './js/ui/expr-hit.js',
  './js/ui/history.js',
  './js/ui/keyboard.js',
  './js/ui/keypad.js',
  './js/ui/longpress.js',
  './js/ui/name-register.js',
  './js/ui/recall.js',
  './js/ui/registers.js',
  './js/ui/settings.js',
  './js/ui/triangle-view.js',
  './manifest.webmanifest',
];

sw.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => sw.skipWaiting()));
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cc-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== sw.location.origin) return;
  event.respondWith(respond(request));
});

/**
 * Cache-first. Every navigation, including the bare `./` of a Home Screen launch and URLs with a query
 * string, gets the cached index.html; the network is used only when nothing is cached.
 * @param {Request} request
 * @returns {Promise<Response>}
 */
async function respond(request) {
  const cache = await caches.open(CACHE);
  const cached =
    request.mode === 'navigate'
      ? await cache.match('./index.html', { ignoreSearch: true })
      : await cache.match(request);
  return cached ?? fetch(request);
}
