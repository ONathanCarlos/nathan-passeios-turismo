// Staging-only worker. Never register this on the production origin.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("push", (event) => {
  let payload;
  try { payload = event.data?.json(); } catch { return; }
  if (payload?.kind !== "paid_test" || typeof payload.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.id)) return;
  event.waitUntil(self.registration.showNotification("Ônix · Pagamento aprovado (TESTE)", {
    body: "Abra o ADM de teste para ver os detalhes. Nenhuma cobrança real.",
    icon: "/onyx-favicon.png",
    tag: "onix-staging-paid-" + payload.id,
    renotify: false,
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const link = new URL("/admin/pagamentos-teste", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const admin = windows.find((window) => window.url === link);
    if (admin) return admin.focus();
    return self.clients.openWindow(link);
  })());
});
