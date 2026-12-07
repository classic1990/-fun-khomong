const CACHE_NAME = 'mixer-logbook-v5';
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/odo-auto.js',
  '/manifest.json',
  '/icon.svg'
];
const APP_ORIGIN = self.location.origin;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // add ทีละไฟล์: CDN ตัวใดล่มจะไม่ทำให้ precache ทั้งหมดล้มเหลว
      return Promise.allSettled(PRECACHE_ASSETS.map((u) => cache.add(u)));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  self.clientsClaim();
});

function isCacheableResponse(res) {
  return res && res.ok && res.type !== 'opaque' && res.type !== 'opaqueredirect';
}

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // ปล่อย request ที่ไม่ใช่ GET (เช่น POST ไป Google Apps Script / Gemini API) ผ่านตรงๆ
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 1) ไฟล์ในเว็บเดียวกัน: Network-first -> cache fallback
  //    ทำให้ผู้ใช้ได้รับ app.js/index.html เวอร์ชันใหม่หลัง deploy เสมอ
  //    และยังใช้งาน offline ได้จาก cache
  if (url.origin === APP_ORIGIN) {
    event.respondWith(
      fetch(request).then((res) => {
        if (isCacheableResponse(res)) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => {
        return caches.match(request).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') {
            return caches.match('/index.html');
          }
          return Response.error();
        });
      })
    );
    return;
  }

  // 2) CDN/ไฟล์ภายนอก: Cache-first + อัปเดตเบื้องหลัง (stale-while-revalidate)
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkPromise = fetch(request).then((res) => {
        if (isCacheableResponse(res)) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return res;
      });

      if (cached) {
        networkPromise.catch(() => {});
        return cached;
      }
      return networkPromise.catch(() => Response.error());
    })
  );
});
