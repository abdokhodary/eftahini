/* sw.js — بيخلي الموقع يشتغل كتطبيق، ويفتح حتى لو النت قاطع
   (بيجيب أحدث نسخة من النت الأول، ولو مفيش نت بيستخدم النسخة المحفوظة) */
const CACHE = "eftahini-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return; // الصوت بيطلب أجزاء، نسيبه
  if (new URL(req.url).origin !== location.origin) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || Response.error()))
  );
});
