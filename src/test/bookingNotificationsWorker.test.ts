import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const script = readFileSync("public/booking-notifications-sw.js", "utf8");

const startWorker = (windowClients: Array<{ url: string; focus: () => void }> = []) => {
  const listeners = new Map<string, (event: unknown) => void>();
  const showNotification = vi.fn();
  const openWindow = vi.fn();
  const scope = {
    location: { origin: "https://onixturismobuzios.com.br" },
    addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(name, listener),
    registration: { showNotification },
    clients: { matchAll: async () => windowClients, openWindow },
  };
  runInNewContext(script, { URL, self: scope });
  const fire = async (name: string, extra: Record<string, unknown> = {}) => {
    const waitUntil = vi.fn();
    listeners.get(name)!({ waitUntil, ...extra });
    await waitUntil.mock.calls[0][0];
  };
  return { fire, showNotification, openWindow };
};

describe("worker de avisos para reservas", () => {
  it("omite dados do cliente independentemente do conteúdo recebido", async () => {
    const { fire, showNotification } = startWorker();
    await fire("push", { data: { json: () => ({ nome: "Nome de teste", email: "teste@example.test" }) } });
    expect(showNotification).toHaveBeenCalledWith("Ônix Turismo · Nova pré-reserva", expect.objectContaining({
      body: "Abra o painel para ver o novo pedido.",
    }));
    expect(JSON.stringify(showNotification.mock.calls)).not.toContain("example.test");
  });

  it("foca o ADM da mesma origem ou abre somente a rota fixa", async () => {
    const focus = vi.fn();
    const other = vi.fn();
    const close = vi.fn();
    const w = startWorker([
      { url: "https://outside.example/admin", focus: other },
      { url: "https://onixturismobuzios.com.br/admin", focus },
    ]);
    await w.fire("notificationclick", { notification: { close, data: { url: "https://outside.example/" } } });
    expect(close).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(w.openWindow).not.toHaveBeenCalled();

    const second = startWorker();
    await second.fire("notificationclick", { notification: { close } });
    expect(second.openWindow).toHaveBeenCalledWith("https://onixturismobuzios.com.br/admin");
  });
});
