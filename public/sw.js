// 龙龙聊天 Service Worker：离线缓存静态文件，添加到主屏幕后没网也能打开
const CACHE = 'longlong-chat-v1';
const ASSETS = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  // API 请求不走缓存：有后端时拿最新数据，没有后端时让 app.js 自己切本地模式
  if (event.request.method !== 'GET' || url.pathname.includes('/api/')) return;

  // 静态文件：先给缓存（秒开、离线可用），同时后台更新缓存
  event.respondWith(
    caches.match(event.request).then(cached => {
      const network = fetch(event.request)
        .then(resp => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE).then(cache => cache.put(event.request, copy));
          }
          return resp;
        })
        .catch(() => cached || caches.match('index.html'));
      return cached || network;
    })
  );
});
