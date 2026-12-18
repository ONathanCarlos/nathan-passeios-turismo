import { createHmac, webcrypto } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { checkoutAvailability, quoteCheckout, type CheckoutFare } from "../../supabase/functions/_shared/checkoutQuote";
import { evaluateProviderOrder, reconcileCheckout, validOrderWebhook, type ExpectedOrder, type GatewayOrder } from "../../supabase/functions/_shared/checkoutOrder";

const fixture: CheckoutFare = { tourKeys: ["escuna"], date: "2027-01-03", adults: 1, childAges: [5, 6, 11],
  baseCents: 7000, method: "pix", pricing: "standard" };
describe("server checkout quote", () => {
  it("charges the full party correctly and counts every person against availability", () => {
    expect(quoteCheckout(fixture)).toMatchObject({ totalCents: 19_500, people: 4, fareCents: 17_500, centralPierCents: 2000 });
    expect(quoteCheckout({ ...fixture, method: "credit" }).totalCents).toBe(21_250);
    expect(quoteCheckout({ ...fixture, date: "2027-01-04" }).totalCents).toBe(17_500);
  });
  it("shares cruise rates, regional charges and card rounding rules", () => {
    expect(quoteCheckout({ ...fixture, tourKeys: ["catamara"] }).centralPierCents).toBe(4000);
    expect(quoteCheckout({ ...fixture, tourKeys: ["arraial"] })).toMatchObject({ regionalPierCents: 0, jardineiraCents: 4000 });
    expect(quoteCheckout({ ...fixture, tourKeys: ["cabofrio"] })).toMatchObject({ regionalPierCents: 6000, jardineiraCents: 4000 });
    expect(quoteCheckout({ ...fixture, tourKeys: ["almoco"], pricing: "lunch", method: "credit", baseCents: 1025 }).totalCents).toBe(4512);
    expect(quoteCheckout({ ...fixture, tourKeys: ["escuna", "catamara"], pricing: "package" }).centralPierCents).toBe(4000);
  });
  it("does not stack discounts or apply them to fees", () => {
    expect(quoteCheckout({ ...fixture, baseCents: 9000, discount: { type: "qr20", tableCents: 10_000 } }).totalCents).toBe(22_000);
    expect(quoteCheckout({ ...fixture, discount: { type: "percentage", basisPoints: 1000 } }).totalCents).toBe(17_750);
    expect(quoteCheckout({ ...fixture, discount: { type: "fixed", cents: 1000 } }).totalCents).toBe(17_000);
    expect(() => quoteCheckout({ ...fixture, discount: { type: "qr20", tableCents: 10_000 } })).toThrow("invalid_discount");
  });
  it("doesn't treat unknown stock as available, and excludes lancha even in a package", () => {
    const escuna = { key: "escuna", confirmedRemaining: 3 };
    expect(checkoutAvailability([escuna], 8)).toBe("sold_out");
    expect(checkoutAvailability([escuna], 3)).toBe("available");
    expect(checkoutAvailability([escuna, { key: "buggy", confirmedRemaining: null }], 2)).toBe("confirm_with_operator");
    expect(checkoutAvailability([escuna, { key: "buggy", confirmedRemaining: 6 }], 2)).toBe("available");
    expect(checkoutAvailability([escuna, { key: "lancha-privada", confirmedRemaining: 10 }], 2)).toBe("excluded");
    expect(checkoutAvailability([{ key: "almoco", unboundedDining: true, confirmedRemaining: null }], 8)).toBe("available");
    expect(() => quoteCheckout({ ...fixture, childAges: [25] })).toThrow("invalid_fare");
  });
});

const orderId = "ORDTST" + "0".repeat(26);
const expectation: ExpectedOrder = { gatewayId: orderId, externalReference: "onix-private-id",
  verifiedSellerId: "123456", totalCents: 7700, method: "credit", mode: "sandbox" };
const approved: GatewayOrder = { id: orderId, external_reference: "onix-private-id", country_code: "BRA",
  user_id: 123456, live_mode: false, status: "processed", total_amount: "77.00", total_paid_amount: "77.00",
  transactions: { payments: [{ status: "processed", status_detail: "accredited", amount: "77.00",
    payment_method: { id: "master", type: "credit_card" } }] } };
describe("Mercado Pago status verification", () => {
  it("requires exact identity, country, amount, currency and tender from provider", () => {
    expect(evaluateProviderOrder(approved, expectation)).toBe("paid");
    for (const changes of [{ total_amount: "7.70" }, { total_paid_amount: "7.70" }, { user_id: "333" },
      { currency: "USD" }, { external_reference: "another" }, { live_mode: true }, { id: "ORDTST" + "1".repeat(26) }]) {
      expect(evaluateProviderOrder({ ...approved, ...changes }, expectation)).toBe("payment_review");
    }
    expect(evaluateProviderOrder(approved, { ...expectation, method: "pix" })).toBe("payment_review");
    expect(evaluateProviderOrder(approved, { ...expectation, mode: "live" })).toBe("payment_review");
    expect(evaluateProviderOrder({ ...approved, status: "refunded" }, expectation)).toBe("payment_review");
  });
  it("does not close a retryable refusal or approve a browser return", () => {
    const notPaid = { ...approved, total_paid_amount: "0", transactions: undefined };
    expect(evaluateProviderOrder({ ...notPaid, status: "failed" }, expectation)).toBe("pending");
    expect(evaluateProviderOrder({ ...notPaid, status: "expired" }, expectation)).toBe("closed");
    expect(evaluateProviderOrder({ ...notPaid, status: "processed" }, expectation)).toBe("payment_review");
  });
  it("doesn't regress paid status on an older pending event, and flags late/reversed payments", () => {
    expect(reconcileCheckout("paid", "pending", false)).toBe("paid");
    expect(reconcileCheckout("closed", "paid", false)).toBe("payment_review");
    expect(reconcileCheckout("pending", "paid", false)).toBe("payment_review");
    expect(reconcileCheckout("paid", "payment_review", true)).toBe("payment_review");
    expect(reconcileCheckout("pending", "paid", true)).toBe("paid");
  });
  it("recognizes a signed Orders webhook without trusting its body for payment", async () => {
    const ts = 1797592000;
    vi.stubGlobal("crypto", webcrypto);
    const signature = createHmac("sha256", "test-signing-secret").update(`id:${orderId.toLowerCase()};request-id:request-1;ts:${ts};`).digest("hex");
    const make = (params: string, sig = signature) => new Request("https://example.test/hook?" + params, {
      method: "POST", headers: { "x-request-id": "request-1", "x-signature": `v1=${sig},ts=${ts}` },
      body: JSON.stringify({ status: "paid", arbitrary: true }),
    });
    const params = "type=order&data.id=" + orderId;
    const check = (req: Request, at = ts * 1000) => validOrderWebhook(req, "test-signing-secret", at);
    expect(await check(make(params))).toBe(orderId);
    expect(await check(make(params, "0".repeat(64)))).toBeNull();
    expect(await check(make(params + "&data.id=" + orderId))).toBeNull();
    expect(await check(make(params), ts * 1000 + 300_001)).toBeNull();
  });
});
