import { describe, expect, it } from "vitest";
import {
  confirmPilot, expirePilot, parseFullBrl, recordSimulation, releasePilot, startPilot,
  type SimulatedReceipt,
} from "@/lib/escunaPaymentPilot";

const now = 1_800_000_000_000;
const example = startPilot("pix", 18470);
const open = releasePilot(example, true, "test-release-1", now);
const receipt: SimulatedReceipt = {
  releaseId: "test-release-1", paymentId: "test-payment-1", approved: true,
  currency: "BRL", method: "pix", amountCents: 18470, environment: "simulation",
};

describe("piloto local de pagamento integral da Escuna", () => {
  it("lê reais em centavos sem arredondar nem aceitar sinal ou formato ambíguo", () => {
    expect(parseFullBrl("184,70")).toBe(18470);
    expect(parseFullBrl("200.2")).toBe(20020);
    for (const input of ["", "-100", "0", "0,99", "12,345", "1.000,00", "1e2", "∞"]) {
      expect(parseFullBrl(input)).toBeNull();
    }
  });
  it("não libera antes de conferir a vaga e não aceita débito", () => {
    expect(releasePilot(example, false, "r", now)).toBe(example);
    expect(() => startPilot("debit" as never, 18470)).toThrow();
    expect(releasePilot(open, true, "other", now)).toBe(open);
  });
  it("mantém valor integral e método selecionado", () => {
    expect(open.fullCents).toBe(18470);
    expect(startPilot("credit", 20299)).toMatchObject({ fullCents: 20299, method: "credit" });
  });
  it.each([
    { approved: false }, { environment: "live" }, { releaseId: "different" }, { paymentId: "" },
    { currency: "USD" }, { method: "credit" }, { amountCents: 18469 }, { amountCents: 18471 },
  ])("não aprova um retorno divergente: %j", (wrong) => {
    expect(recordSimulation(open, { ...receipt, ...wrong } as SimulatedReceipt, now)).toBe(open);
  });
  it("separa pago de confirmado e torna retorno repetido inócuo", () => {
    expect(confirmPilot(open)).toBe(open);
    const paid = recordSimulation(open, receipt, now);
    expect(paid.phase).toBe("paid");
    expect(recordSimulation(paid, receipt, now)).toBe(paid);
    const confirmed = confirmPilot(paid);
    expect(confirmed.phase).toBe("confirmed");
    expect(confirmPilot(confirmed)).toBe(confirmed);
  });
  it("não aceita pagamento simulado após o prazo", () => {
    expect(expirePilot(open, now + 1_799_999)).toBe(open);
    expect(recordSimulation(open, receipt, now + 1_800_000).phase).toBe("expired");
  });
});
