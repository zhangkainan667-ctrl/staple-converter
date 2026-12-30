/* 主食换算 · Service Worker
   在线优先：在线时总是取最新文件并更新缓存；离线、弱网或请求失败时回退到缓存。 */

const VERSION = 'staple-converter-v3';
const NETWORK_TIMEOUT_MS = 4000;

const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

function fromCache(request) {
  return caches.match(request, { ignoreSearch: true }).then((cached) => {
    if (cached) return cached;
    if (request.mode === 'navigate') {
      return caches.match('./index.html').then((fallback) => fallback || Response.error());
    }
    return Response.error();
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    new Promise((resolve) => {
      let settled = false;
      let timer = 0;

      const finish = (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(response);
      };

      // 网络太慢或连不上时，先用缓存顶上，保证离线/弱网也能秒开
      timer = setTimeout(() => {
        fromCache(request)
          .then((cached) => {
            if (cached && cached.type !== 'error') finish(cached);
          })
          .catch(() => {});
      }, NETWORK_TIMEOUT_MS);

      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(VERSION)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
            finish(response);
          } else {
            // 服务端返回错误状态（如 401/404/500）时优先用缓存
            fromCache(request)
              .then((cached) => finish(cached.type === 'error' ? response : cached))
              .catch(() => finish(response));
          }
        })
        .catch(() => {
          fromCache(request)
            .then((cached) => finish(cached))
            .catch(() => finish(Response.error()));
        });
    })
  );
});
