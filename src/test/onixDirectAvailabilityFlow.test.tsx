import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { OnixTestCheckout } from "@/pages/OnixTestCheckout";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/lib/adminAuth", () => ({ getAdminToken: () => null, useIsAdmin: () => false }));
const date = new Date(Date.now() + 172800000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const pix = "TESTE-PIX-SEM-VALOR";
const body = (action: string) => invoke.mock.calls.filter(([, arg]) => arg.body.action === action);
const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  invoke.mockReset();
});

it("bloqueia oito para três vagas, mas libera Pix direto quando as três cabem", async () => {
  invoke.mockImplementation(async (_fn, { body: input }) => {
    if (input.action === "available") {
      return { data: { ok: true, open: true, available: 3, base: 7000, central: false, mode: "mock" }, error: null };
    }
    return { data: { ok: true, checkout: { id: input.id, day: date, seats: 3, method: "pix", state: "pending",
      amount: 21000, expires: date + "T13:00:00.000Z", payment: { pixCode: pix }, voucher: null } }, error: null };
  });
  const { container } = render(<MemoryRouter><OnixTestCheckout /></MemoryRouter>);
  fill(/data do passeio/i, date);
  const submit = container.querySelector("button[type=submit]") as HTMLButtonElement;
  expect(submit).not.toBeNull();
  await waitFor(() => expect(submit).toBeEnabled());
  fill(/responsável/i, "Pessoa Teste");
  fill(/e-mail/i, "teste@example.invalid");
  fill(/whatsapp/i, "5500000000000");
  fireEvent.click(screen.getByRole("checkbox"));
  fill(/adultos/i, "8");
  expect(submit).toBeDisabled();
  expect(screen.getByText(/seu grupo tem 8 pessoas, mas só há 3 vagas/i)).toBeVisible();
  fireEvent.click(submit);
  expect(body("request")).toHaveLength(0);
  expect(screen.queryByDisplayValue(pix)).toBeNull();

  fill(/adultos/i, "3");
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  expect(await screen.findByDisplayValue(pix)).toBeVisible();
  expect(body("request")).toHaveLength(1);
  expect(body("request")[0][1].body.adults).toBe(3);
  expect(body("request")[0][1].body.expected).toBe(21000);
  expect(body("admin_release")).toHaveLength(0);
});
