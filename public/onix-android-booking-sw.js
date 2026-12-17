self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", (event) => {
  let notification;
  try { notification = event.data?.json(); } catch { return; }
  const test = notification?.kind === "test";
  if (!test && (notification?.kind !== "booking" || typeof notification.id !== "string" ||
      !/^[0-9a-f-]{36}$/.test(notification.id))) return;
  event.waitUntil(self.registration.showNotification("Ônix Turismo Búzios", {
    body: test ? "Teste: nova pré-reserva recebida. Nenhuma reserva real foi criada." : "Nova pré-reserva recebida. Consulte a aba Reservas no CMS.",
    icon: "/onyx-favicon.png",
    tag: test ? "onix-reserva-teste" : "onix-reserva-" + notification.id,
    renotify: test,
    silent: false,
    vibrate: [200, 80, 180],
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL("/admin", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const admin = windows.find((client) => client.url === target);
    if (admin) return admin.focus();
    return self.clients.openWindow(target);
  })());
});
