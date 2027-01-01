const cacheName = "bookease-offline-v1";
self.addEventListener("push", (event) => {
  const { kind, tag } = event.data?.json() ?? {};
  const reminder = kind === 24 || kind === 2;
  event.waitUntil(
    self.registration.showNotification(reminder ? "Appointment reminder" : "New online booking", {
      body: reminder
        ? "Your appointment starts in about " + kind + " hours."
        : "Open BookEase to review the request.",
      icon: "/pwa-192x192.png",
      tag,
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/bookings"));
});
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(["/offline.html", "/apple-touch-icon.png"]))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("bookease-offline-") && key !== cacheName)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const icon = url.pathname === "/apple-touch-icon.png";
  if (!icon && request.mode !== "navigate") return;
  event.respondWith(
    fetch(request).catch(async (error) => {
      const fallback = await caches.match(icon ? url.pathname : "/offline.html", { cacheName });
      if (!fallback) throw error;
      if (fallback.redirected) return new Response(fallback.body, { headers: fallback.headers });
      return fallback;
    }),
  );
});
