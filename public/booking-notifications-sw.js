// Dedicated worker: no fetch handlers or caches. Do not show customer PII on the lock screen.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", (event) => {
  event.waitUntil(self.registration.showNotification("Ônix Turismo · Nova pré-reserva", {
    body: "Abra o painel para ver o novo pedido.",
    icon: "/onyx-favicon.png",
    badge: "/onyx-favicon.png",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL("/admin", self.location.origin);
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const panel = windows.find((client) => {
      const location = new URL(client.url);
      return location.origin === target.origin && location.pathname === target.pathname;
    });
    if (panel) await panel.focus();
    else await self.clients.openWindow(target.href);
  })());
});
