/* Chỉ cho thư mục quetbai/: luôn lấy bản mới trên mạng, không dùng bản lưu của GIAOTIENSMART. Không lưu gì. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' }));
});
