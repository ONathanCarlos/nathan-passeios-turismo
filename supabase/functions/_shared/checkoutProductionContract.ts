import { checkoutInstructions } from "./checkoutGateway.ts";
import { cents, type GatewayOrder } from "./checkoutOrder.ts";

const ORDER_ENDPOINT = "https://api.mercadopago.com/v1/orders" as const;
const CHECKOUT_ORIGIN = "https://onixturismobuzios.com.br";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
type Method = "pix" | "credit";

// Deliberately unbound. Do not derive method support from strings, browser flags,
// an Access Token alone, or successful fixtures. This module has no transport.
export const productionOrderSupport = Object.freeze({
  pix: "checkout_api_orders_entitlement_unverified",
  credit: "signed_in_credit_only_unverified",
} as const);

type PersistedCandidate = {
  id: string; totalCents: number; sellerId: string; method: Method;
  payerEmail?: string; returnUrl?: string;
};

type CandidateResponse = GatewayOrder & {
  checkout_url?: string;
  transactions?: { payments?: {
    amount?: string;
    payment_method?: {id?: string; type?: string; qr_code?: string; qr_code_base64?: string};
  }[] };
};

// Offline candidate for contract review. Any later integration must build from
// a persisted quote/attempt, not from mutable catalog text or request values.
export function describeProductionOrder(input: PersistedCandidate) {
  if (!UUID.test(input.id) || !/^\d{1,24}$/.test(input.sellerId) ||
      !Number.isSafeInteger(input.totalCents) || input.totalCents < 100 || input.totalCents > 100_000_000 ||
      (input.method !== "pix" && input.method !== "credit")) throw new Error("invalid_order_candidate");
  const amount = String(Math.floor(input.totalCents / 100)) + "." + String(input.totalCents % 100).padStart(2,"0");
  const externalReference = "onix-" + input.id;
  const base = { type:"online", total_amount:amount, external_reference:externalReference };
  let payload;
  if (input.method === "pix") {
    const email = input.payerEmail;
    if (!email || email.length > 128 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("invalid_payer_email");
    payload = {...base, processing_mode:"automatic", payer:{email},
      transactions:{payments:[{amount,expiration_time:"PT30M",payment_method:{id:"pix",type:"bank_transfer"}}]}};
  } else {
    const url = new URL(input.returnUrl || "");
    if (url.origin !== CHECKOUT_ORIGIN || url.pathname !== "/pagamento/retorno" ||
        url.href !== CHECKOUT_ORIGIN + "/pagamento/retorno") throw new Error("invalid_order_return");
    payload = {...base, processing_mode:"manual", expiration_time:"PT30M",
      items:[{title:"Reserva Ônix Turismo",unit_price:amount,quantity:1}],
      config:{online:{success_url:url.href,failure_url:url.href,pending_url:url.href,auto_return:"all"},
        payment_method:{max_installments:1,not_allowed_types:[
          "account_money","debit_card","prepaid_card","ticket","bank_transfer","wallet",
        ]}}};
  }
  return {url:ORDER_ENDPOINT, idempotencyKey:input.id, externalReference,
    sellerId:input.sellerId, method:input.method,totalCents:input.totalCents, body:JSON.stringify(payload)};
}

type Plan = ReturnType<typeof describeProductionOrder>;

// For an ambiguous result, keep the same immutable attempt and reconcile;
// never turn an HTTP error/malformed response into permission for a new charge.
// Even a valid creation receipt can supply instructions only, never approval.
export function inspectProductionCreateResponse(plan: Plan, httpStatus: number, body: unknown) {
  const unknown = {outcome:"unknown" as const};
  if (httpStatus !== 201 || !body || typeof body !== "object") return unknown;
  const o = body as CandidateResponse;
  if (typeof o.id !== "string" || !/^ORD[A-Z0-9]{26}$/.test(o.id) ||
      String(o.user_id) !== plan.sellerId || o.external_reference !== plan.externalReference ||
      cents(o.total_amount) !== plan.totalCents || o.live_mode === false ||
      (o.currency == null ? o.country_code !== "BRA" : o.currency !== "BRL") ||
      (o.country_code != null && o.country_code !== "BRA")) return unknown;
  const payments = o.transactions?.payments;
  if (plan.method === "pix") {
    if (!Array.isArray(payments) || payments.length !== 1 ||
        payments[0]?.payment_method?.id !== "pix" ||
        payments[0]?.payment_method?.type !== "bank_transfer" ||
        cents(payments[0]?.amount) !== plan.totalCents) return unknown;
  }
  return {outcome:"created" as const, gatewayId:o.id, instructions:checkoutInstructions(o,plan.method)};
}
