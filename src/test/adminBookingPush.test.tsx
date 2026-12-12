import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminBookingPush } from "@/components/admin/AdminBookingPush";
import * as push from "@/lib/bookingPush";

vi.mock("@/lib/bookingPush", () => ({
  bookingPushApplicationKey: vi.fn(() => new Uint8Array(65)),
  browserSupportsBookingPush: vi.fn(),
  deleteBookingPushSubscription: vi.fn(),
  ensureBookingPushWorker: vi.fn(),
  findBookingPushRegistration: vi.fn(),
  getBookingPushConfig: vi.fn(),
  saveBookingPushSubscription: vi.fn(),
}));

const key = "public-key";
const configure = { ok: true as const, publicKey: key };
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/example",
  unsubscribe: vi.fn(async () => true),
} as unknown as PushSubscription;

const grant = (permission: NotificationPermission, request = vi.fn(async () => "granted" as const)) => {
  vi.stubGlobal("Notification", { permission, requestPermission: request });
  return request;
};
const register = (current: PushSubscription | null = null) => ({
  pushManager: { getSubscription: vi.fn(async () => current), subscribe: vi.fn(async () => subscription) },
}) as unknown as ServiceWorkerRegistration;

describe("avisos de reservas no painel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(push.browserSupportsBookingPush).mockReturnValue(true);
    vi.mocked(push.getBookingPushConfig).mockResolvedValue(configure);
    vi.mocked(push.findBookingPushRegistration).mockResolvedValue(undefined);
    vi.mocked(push.saveBookingPushSubscription).mockResolvedValue({ ok: true });
    vi.mocked(push.deleteBookingPushSubscription).mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("pede permissão apenas no clique e salva a inscrição depois de permitir", async () => {
    const request = grant("default");
    const registration = register();
    vi.mocked(push.ensureBookingPushWorker).mockResolvedValue(registration);
    render(<AdminBookingPush />);
    const enable = await screen.findByRole("button", { name: "Ativar notificações" });
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(enable);
    await screen.findByRole("button", { name: "Desativar neste aparelho" });
    expect(request).toHaveBeenCalledTimes(1);
    expect(registration.pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array),
    });
    expect(push.saveBookingPushSubscription).toHaveBeenCalledWith(subscription);
  });

  it("nunca pede permissão quando servidor ou navegador não suporta avisos", async () => {
    const request = grant("default");
    vi.mocked(push.getBookingPushConfig).mockResolvedValue({ ok: true });
    render(<AdminBookingPush />);
    await screen.findByText(/não estão configurados/);
    expect(screen.queryByRole("button", { name: "Ativar notificações" })).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("remove inscrição do servidor antes de cancelar no aparelho", async () => {
    grant("granted");
    vi.mocked(push.findBookingPushRegistration).mockResolvedValue(register(subscription));
    render(<AdminBookingPush />);
    const disable = await screen.findByRole("button", { name: "Desativar neste aparelho" });
    fireEvent.click(disable);
    await waitFor(() => expect(push.deleteBookingPushSubscription).toHaveBeenCalledWith(subscription.endpoint));
    expect(subscription.unsubscribe).toHaveBeenCalled();
    await screen.findByRole("button", { name: "Ativar notificações" });
  });
});
