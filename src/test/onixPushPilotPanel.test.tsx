// @vitest-environment-options {"url":"https://id-preview--e52cb92f-bc76-4ce1-935e-5b4a0c257527.lovable.app/admin"}
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { it, vi, expect } from "vitest";
import { AdminPushPilot } from "@/components/admin/AdminPushPilot";
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/lib/adminAuth", () => ({ getAdminToken: () => "test-token" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));

it("requests permission on tap, sends a synthetic test, and can unsubscribe", async () => {
  const requestPermission = vi.fn().mockResolvedValue("granted");
  const unsubscribe = vi.fn().mockResolvedValue(true);
  const sub = { unsubscribe, toJSON: () => ({ endpoint: "test" }) };
  const subscribe = vi.fn().mockResolvedValue(sub);
  const register = vi.fn().mockResolvedValue({
    active: { scriptURL: location.origin + "/onix-push-pilot-sw.js", state: "activated" },
    pushManager: { getSubscription: vi.fn().mockResolvedValue(null), subscribe },
  });
  const set = (obj: object, name: string, value: unknown) =>
    Object.defineProperty(obj, name, { configurable: true, value });
  set(window, "isSecureContext", true);
  set(window, "PushManager", class {});
  set(window, "Notification", { permission: "default", requestPermission });
  set(navigator, "serviceWorker", { getRegistration: vi.fn().mockResolvedValue(undefined), register });
  invoke.mockImplementation((_name, { body }) => Promise.resolve({
    data: body.action === "config" ? { ok: true, publicKey: "B" + "A".repeat(86) } : { ok: true },
  }));
  render(<AdminPushPilot />);
  const enable = await screen.findByRole("button", { name: "Receber notificações" });
  expect(requestPermission).not.toHaveBeenCalled();
  fireEvent.click(enable);
  expect(requestPermission).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByRole("button", { name: "Enviar aviso de teste" }));
  await screen.findByText("Teste enviado ao Chrome.", { exact: false });
  expect(subscribe).toHaveBeenCalledTimes(1);
  expect(invoke).toHaveBeenCalledWith("admin-push-pilot", {
    body: { action: "test", token: "test-token", subscription: { endpoint: "test" } },
  });
  fireEvent.click(screen.getByRole("button", { name: "Desativar neste Chrome" }));
  await waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));
  expect(await screen.findByRole("button", { name: "Receber notificações" })).toBeInTheDocument();
});
