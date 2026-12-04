// Service worker: shows the timer notification when the server sends it, even if the site is closed or the phone is locked.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    /* no payload */
  }
  event.waitUntil(
    (async () => {
      // The open page rings by itself (a chime and "DONE!"): no second alert on top of it.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (windows.some((w) => w.visibilityState === "visible")) return;
      await self.registration.showNotification(data.title || "Timer done", {
        body: data.body || "",
        tag: data.tag || "timer",
        icon: "/app-icon-192.png",
        badge: "/app-icon-192.png",
        vibrate: [300, 150, 300, 150, 600],
        requireInteraction: true,
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (windows.length) return windows[0].focus();
      return self.clients.openWindow("/");
    })(),
  );
});
