self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", (event) => {
  let kind;
  try { kind = event.data?.json()?.kind; } catch { return; }
  if (kind !== "onix-push-pilot") return;
  event.waitUntil(self.registration.showNotification("Ônix Turismo Búzios", {
    body: "Teste: nova pré-reserva recebida. Nenhuma reserva real foi criada.",
    icon: "/onyx-favicon.png",
    tag: "onix-push-pilot",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL("/admin", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const admin = windows.find((client) => new URL(client.url).pathname === "/admin");
    if (admin) return admin.focus();
    return self.clients.openWindow(target);
  })());
});
