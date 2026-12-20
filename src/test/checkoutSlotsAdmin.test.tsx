import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReservasSection } from "@/components/admin/sections/ReservasSection";
import { brasiliaSlotInstant, eligibleSlotTour, slotDayRange, slotLocalTime } from "../../supabase/functions/_shared/checkoutAdminSlots";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/components/admin/AdminPushPilot", () => ({ AdminPushPilot: () => null }));
vi.mock("@/components/admin/PaymentConnectionCheck", () => ({ PaymentConnectionCheck: () => null }));
vi.mock("@/lib/adminAuth", () => ({ getAdminToken: () => "mock-admin-token", useIsAdmin: () => false }));
vi.mock("@/lib/db", () => ({ fetchReservas: async () => [], updateReservaStatus: vi.fn() }));

const slot = { id: "slot", starts_at: "2099-12-19T17:30:00.000Z", time: "14:30", remaining: 3, revision: 2 };
function mount() {
  const cache = new QueryClient();
  render(<QueryClientProvider client={cache}><ReservasSection /></QueryClientProvider>);
}
async function open() {
  fireEvent.click(await screen.findByRole("button", { name: "Vagas por data e horário" }));
  await screen.findByRole("option", { name: "Buggy" });
  fireEvent.change(screen.getByLabelText("Data do passeio"), { target: { value: "2099-12-19" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Passeio" }), { target: { value: "buggy" } });
  await screen.findByRole("button", { name: "14:30 · 3 vagas" });
}
function responder(action: string, saveResult: unknown = { data: { ok: true }, error: null }) {
  if (action === "checkout_slot_tours") return { data: { ok: true, tours: [{ key: "buggy", nome_pt: "Buggy" }] }, error: null };
  if (action === "checkout_slots_for_day") return { data: { ok: true, slots: [slot] }, error: null };
  return saveResult;
}

describe("Ônix / ADM / Reservas: horários de pagamento", () => {
  beforeEach(() => {
    invoke.mockReset();
    vi.stubEnv("VITE_ONIX_DEPARTURE_ADMIN", "1");
    vi.stubEnv("VITE_ONIX_CHECKOUT_STAGING", "");
  });
  afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

  it("stays hidden when only the checkout feature is on", async () => {
    vi.stubEnv("VITE_ONIX_DEPARTURE_ADMIN", "");
    vi.stubEnv("VITE_ONIX_CHECKOUT_STAGING", "1");
    mount();
    await screen.findByRole("button", { name: "Atualizar" }).then((button) => waitFor(() => expect(button).toBeEnabled()));
    expect(screen.queryByRole("button", { name: "Vagas por data e horário" })).not.toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("creates a new departure with an explicit, absolute 15 seats without staging payments", async () => {
    invoke.mockImplementation(async (_name, { body }) => responder(body.action));
    mount();
    await open();
    fireEvent.change(screen.getByLabelText("Horário (Brasília)"), { target: { value: "16:00" } });
    fireEvent.change(screen.getByLabelText("Vagas livres"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar vagas" }));
    await screen.findByText("Vagas salvas para este horário.");
    expect(invoke).toHaveBeenCalledWith("admin-data", { body: {
      action: "checkout_slot_save", token: "mock-admin-token", tour_key: "buggy",
      date: "2099-12-19", time: "16:00", remaining: 15, expected_revision: null,
    } });
  });

  it("cannot save when the isolated schema is missing", async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: "departure_schema_unavailable" }) } } });
    mount();
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Vagas por data e horário" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar vagas" })).not.toBeInTheDocument();
    expect(invoke.mock.calls.some(([, arg]) => arg.body.action === "checkout_slot_save")).toBe(false);
  });

  it("closes only the selected departure and clears stale edits if inventory changed", async () => {
    invoke.mockImplementation(async (_name, { body }) => responder(body.action, {
      data: null, error: { context: { json: async () => ({ error: "slot_changed_refresh" }) } },
    }));
    mount();
    await open();
    fireEvent.click(screen.getByRole("button", { name: "14:30 · 3 vagas" }));
    expect(screen.getByLabelText("Vagas livres")).toHaveValue(3);
    fireEvent.change(screen.getByLabelText("Vagas livres"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar vagas" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("As vagas mudaram");
    expect(invoke).toHaveBeenCalledWith("admin-data", { body: {
      action: "checkout_slot_save", token: "mock-admin-token", tour_key: "buggy",
      date: "2099-12-19", time: "14:30", remaining: 0, expected_revision: 2,
    } });
    expect(screen.getByLabelText("Vagas livres")).not.toHaveValue(0);
    await waitFor(() => expect(invoke.mock.calls.filter(([, arg]) => arg.body.action === "checkout_slots_for_day").length).toBeGreaterThan(1));
  });

  it("cannot accidentally patch an existing time from the new-slot form", async () => {
    invoke.mockImplementation(async (_name, { body }) => responder(body.action));
    mount();
    await open();
    fireEvent.change(screen.getByLabelText("Horário (Brasília)"), { target: { value: "14:30" } });
    fireEvent.change(screen.getByLabelText("Vagas livres"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar vagas" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Este horário já existe");
    expect(invoke.mock.calls.some(([, arg]) => arg.body.action === "checkout_slot_save")).toBe(false);
  });
});

describe("parsing of local slot dates", () => {
  it("keeps midnight and next UTC day attached to the Brasília date", () => {
    expect(brasiliaSlotInstant("2099-12-19", "23:30")).toBe("2099-12-20T02:30:00.000Z");
    expect(slotLocalTime("2099-12-20T02:30:00.000Z")).toEqual({ date: "2099-12-19", time: "23:30" });
    expect(slotDayRange("2099-12-19")).toEqual({ from: "2099-12-19T03:00:00.000Z", until: "2099-12-20T03:00:00.000Z" });
    expect(brasiliaSlotInstant("2099-02-29", "10:00")).toBeNull();
    expect(brasiliaSlotInstant("2099-12-19", "24:00")).toBeNull();
  });
  it("rejects speedboat keys and labels", () => {
    expect(eligibleSlotTour({ key: "lancha_privada", nome_pt: "Barco particular" })).toBe(false);
    expect(eligibleSlotTour({ key: "barco", nome_pt: "Lancha particular" })).toBe(false);
    expect(eligibleSlotTour({ key: "buggy", nome_pt: "Buggy" })).toBe(true);
  });
});
