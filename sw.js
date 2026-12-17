/* رسالة — Service Worker
   استراتيجية: cache-first للهيكل والبيانات، ثم الشبكة.
   بعد أول تحميل ناجح يعمل التطبيق كاملًا بدون إنترنت.
   غيّر CACHE_VERSION عند تعديل أي ملف لتحديث النسخة عند المستخدمين. */
const CACHE_VERSION = 'resala-v1.35.0';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './data.js',
  './reciters.js',
  './app.js',
  './manifest.json',
  './native/resala-native.js',
  './assets/logo.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon-32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch((err) => console.warn('[resala sw] precache partial:', err))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ('focus' in c) return c.focus(); }
      if (self.clients.openWindow) return self.clients.openWindow('./index.html#/prayer');
    })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                 // لا نتدخّل في HEAD/POST (فحص ملف APK أو المساعد)
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // الطلبات الخارجية تُترك للشبكة كما هي
  if (/\.apk$/i.test(url.pathname)) return;          // ملف التطبيق يتنزّل من الشبكة مباشرة (لا نملأ الكاش)

  // التنقل بين الصفحات: من الكاش أولًا حتى يعمل بدون إنترنت
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((hit) => hit || fetch(req).catch(() => caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
    })
  );
});
