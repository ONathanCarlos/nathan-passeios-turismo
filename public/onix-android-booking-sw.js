self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", (event) => {
  let notification;
  try { notification = event.data?.json(); } catch { return; }
  const payment = notification?.kind === "payment_paid" || notification?.kind === "payment_review";
  if (payment) {
    if (typeof notification.id !== "string" || !/^[0-9a-f-]{36}$/.test(notification.id)) return;
    const paid = notification.kind === "payment_paid";
    event.waitUntil(self.registration.showNotification(paid ? "Pagamento aprovado" : "Pagamento em análise", {
      body: paid ? "Toque para conferir a reserva no ADM." : "Abra o ADM para conferir o pagamento.",
      icon: "/onyx-favicon.png",
      tag: "onix-payment-" + notification.id + "-" + (paid ? "paid" : "review"),
      renotify: false,
      silent: false,
      vibrate: [200, 80, 180],
    }));
    return;
  }
  const test = notification?.kind === "test";
  if (!test && (notification?.kind !== "booking" || typeof notification.id !== "string" ||
      !/^[0-9a-f-]{36}$/.test(notification.id))) return;
  const candidate = notification.clientFirstName;
  const first = typeof candidate === "string" && [...candidate].length <= 28 &&
    /^\p{L}[\p{L}\p{M}]*(?:['’-]\p{L}[\p{L}\p{M}]*)*$/u.test(candidate) ? candidate : null;
  const body = test
    ? (first ? `Cliente: ${first} (exemplo). Nenhuma reserva foi criada.` : "Nenhuma reserva foi criada.")
    : (first ? `Cliente: ${first}. Toque para abrir o ADM.` : "Toque para abrir o ADM e ver os detalhes.");
  event.waitUntil(self.registration.showNotification(test ? "Teste: nova pré-reserva" : "Nova pré-reserva", {
    body,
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
