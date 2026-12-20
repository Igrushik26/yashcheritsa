/* ===================================================================
   sw.js — service worker «Ящерицы»: офлайн-работа установленного приложения.
   Стратегии:
   • страница и скрипты приложения — сначала сеть, при отсутствии сети — из кэша
     (обновления приходят сразу, без «застрявших» старых версий);
   • vendor/ (MediaPipe 0.10.14, ~25 МБ) и шрифты — из кэша после первой загрузки
     (MediaPipe кэшируется при первом включении камеры, а не при установке);
   • картинки и иконки — из кэша.
   При изменении состава файлов оболочки (SHELL) поднимите VERSION: старые кэши удалятся.
   Данные пациента здесь не хранятся: они в localStorage, service worker их не видит.
   =================================================================== */
const VERSION = 'v9-step2.8-5';
const SHELL_CACHE = 'yash-shell-' + VERSION;
const RUNTIME_CACHE = 'yash-runtime-' + VERSION;
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './voice-lines.js', './state.js', './domain.js', './api.js', './ui.js', './cv.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon-180.png',
  './assets/lizard_0.png', './assets/lizard_1.png', './assets/lizard_2.png', './assets/lizard_3.png', './assets/lizard_4.png',
  './assets/lizard_5.png', './assets/lizard_6.png', './assets/lizard_7.png', './assets/lizard_8.png', './assets/lizard_9.png',
];

/* cache: 'reload' / 'no-cache' — мимо HTTP-кэша браузера. Без этого хостинг (GitHub Pages кэширует на 10 минут)
   и Safari на iPhone продолжают отдавать старые скрипты после обновления. */
self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('yash-') && k !== SHELL_CACHE && k !== RUNTIME_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isFont = (u) => u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) {
    const c = await caches.open(RUNTIME_CACHE);
    c.put(req, res.clone());
  }
  return res;
}

async function networkFirst(req) {
  try {
    /* у навигационного запроса нельзя менять параметры — запрашиваем тот же адрес заново */
    const res = await (req.mode === 'navigate'
      ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      : fetch(req, { cache: 'no-cache' }));
    if (res && res.ok) {
      const c = await caches.open(SHELL_CACHE);
      c.put(req, res.clone());
    }
    return res;
  } catch (e) {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const page = await caches.match('./index.html');
      if (page) return page;
    }
    throw e;
  }
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.includes('/vendor/') || /\.(png|jpg|svg|webp)$/i.test(url.pathname)) { ev.respondWith(cacheFirst(req)); return; }
    ev.respondWith(networkFirst(req));
    return;
  }
  if (isFont(url)) ev.respondWith(cacheFirst(req));
});
