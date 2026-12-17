// @vitest-environment-options {"url":"https://onixturismobuzios.com.br/admin"}
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AdminPushPilot } from "@/components/admin/AdminPushPilot";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/lib/adminAuth", () => ({ getAdminToken: () => "test-token" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));

it("does not expose Windows enrollment yet", () => {
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Chrome Windows" });
  render(<AdminPushPilot />);
  expect(screen.queryByRole("button", { name: "Receber notificações" })).not.toBeInTheDocument();
  expect(invoke).not.toHaveBeenCalled();
});

it("enrolls only after a tap on Android, sends a labeled test and removes the server enrollment on stop", async () => {
  const set = (obj: object, name: string, value: unknown) =>
    Object.defineProperty(obj, name, { configurable: true, value });
  set(navigator, "userAgent", "Chrome Android");
  set(window, "isSecureContext", true);
  set(window, "PushManager", class {});
  const permission = vi.fn().mockResolvedValue("granted");
  set(window, "Notification", { permission: "default", requestPermission: permission });
  const unsubscribe = vi.fn().mockResolvedValue(true);
  const register = vi.fn().mockResolvedValue({
    active: { scriptURL: location.origin + "/onix-android-booking-sw.js", state: "activated" },
    pushManager: {
      getSubscription: vi.fn().mockResolvedValue(null),
      subscribe: vi.fn().mockResolvedValue({ unsubscribe, toJSON: () => ({ endpoint: "only-a-test" }) }),
    },
  });
  set(navigator, "serviceWorker", { getRegistration: vi.fn().mockResolvedValue(undefined), register });
  invoke.mockImplementation((_key, { body }) => Promise.resolve({
    data: body.action === "config" ? { ok: true, publicKey: "B" + "A".repeat(86), active: false } : { ok: true },
  }));
  render(<AdminPushPilot />);
  const enable = await screen.findByRole("button", { name: "Receber notificações" });
  expect(permission).not.toHaveBeenCalled();
  fireEvent.click(enable);
  const showName = await screen.findByRole("checkbox", { name: /Mostrar primeiro nome/ });
  expect(showName).not.toBeChecked();
  fireEvent.click(showName);
  expect(await screen.findByText("Primeiro nome ativado para este Chrome.")).toBeInTheDocument();
  expect(screen.getByRole("checkbox", { name: /Mostrar primeiro nome/ })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Enviar aviso de teste" }));
  await screen.findByText("Teste enviado ao Chrome.", { exact: false });
  fireEvent.click(screen.getByRole("button", { name: "Desativar neste Chrome" }));
  expect(await screen.findByText("Avisos desativados neste navegador.")).toBeInTheDocument();
  expect(register).toHaveBeenCalledWith("/onix-android-booking-sw.js", { scope: "/onix-android-booking/" });
  expect(invoke.mock.calls.map(([name, payload]) => [name, payload.body.action])).toEqual([
    ["admin-push-android", "config"], ["admin-push-android", "subscribe"],
    ["admin-push-android", "name_preference"], ["admin-push-android", "test"], ["admin-push-android", "unsubscribe"],
  ]);
  expect(invoke.mock.calls[2][1].body.showFirstName).toBe(true);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});
