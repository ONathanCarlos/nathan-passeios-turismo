import { cents, type GatewayOrder, type ExpectedOrder, evaluateProviderOrder } from "./checkoutOrder.ts";

export interface CheckoutRequest {
  orderKey: string;
  lineTitle: string;
  cents: number;
  method: "pix" | "credit";
  returnUrl: string;
}
const API = "https://api.mercadopago.com/v1/orders";
const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const ORDER_ID = /^ORD(?:TST)?[A-Z0-9]{26}$/;

type GatewayResponse = GatewayOrder & {
  checkout_url?: string;
  transactions?: { payments?: {
    payment_method?: { qr_code?: string; qr_code_base64?: string };
  }[] };
};

export function officialCreditLink(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  try {
    const u = new URL(raw);
    return u.origin === "https://www.mercadopago.com.br" && !u.username && !u.password
      && u.pathname.startsWith("/checkout/") ? u.href : null;
  } catch { return null; }
}

export function checkoutInstructions(o: GatewayResponse, method: CheckoutRequest["method"]) {
  if (method === "credit") {
    const creditUrl = officialCreditLink(o.checkout_url);
    return creditUrl ? { creditUrl } : null;
  }
  const p = o.transactions?.payments?.[0]?.payment_method;
  const code = p?.qr_code;
  const image = p?.qr_code_base64;
  if (typeof code !== "string" || !/^000201[ -~]{20,994}$/.test(code) ||
      typeof image !== "string" || !/^iVBORw0KGgo[A-Za-z0-9+/=]{10,150000}$/.test(image)) return null;
  return { pixCode: code, pixImage: image };
}

// Sandbox only until the real seller and every public workflow have been
// verified. Idempotency key must be persisted before provider interaction.
// Never substitute a new key after a network error or unverified response.
export interface StagingOrderGate {
  create: string;
  sellerId: string;
  returnOrigin: string;
}
export async function sandboxGateway(accessToken: string, transport: typeof fetch = fetch, gate?: StagingOrderGate) {
  if (!accessToken.trim()) throw new Error("sandbox_not_configured");
  const request = async <T>(url: string, body?: object, idempotency?: string): Promise<T> => {
    const response = await transport(url, { method: body ? "POST" : "GET", redirect: "error",
      signal: AbortSignal.timeout(12000), headers: {
        Authorization: "Bearer " + accessToken, Accept: "application/json",
        ...(body ? { "Content-Type": "application/json", "X-Idempotency-Key": idempotency! } : {}),
      }, body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error("provider_unavailable_do_not_retry_with_new_key");
    return await response.json() as T;
  };
  const seller = await request<{ id?: string | number; tags?: string[]; site_id?: string }>("https://api.mercadolibre.com/users/me");
  const sellerId = String(seller.id);
  if (!seller.tags?.includes("test_user") || seller.site_id !== "MLB" || !/^\d+$/.test(sellerId)) {
    throw new Error("sandbox_seller_not_verified");
  }
  const creationEnabled = gate?.create === "private-test-only" && gate.sellerId === sellerId;
  return {
    creationEnabled,
    async start(quote: CheckoutRequest) {
      if (!creationEnabled) throw new Error("sandbox_order_creation_disabled");
      if (!UUID.test(quote.orderKey) || !Number.isSafeInteger(quote.cents) || quote.cents < 100 ||
          quote.cents > 100_000_000 || !["pix","credit"].includes(quote.method)) throw new Error("invalid_sandbox_checkout");
      const url = new URL(quote.returnUrl);
      if (url.origin !== gate?.returnOrigin || url.pathname !== "/pagamento/retorno-teste" ||
          url.protocol !== "https:" || url.username || url.password || url.hash || url.search ||
          /(^|\.)(onixturismobuzios|nathanturismo)\.com\.br$/i.test(url.hostname)) throw new Error("unsafe_sandbox_return");
      const amount = String(Math.floor(quote.cents / 100)) + "." + String(quote.cents % 100).padStart(2, "0");
      const common = { type: "online", total_amount: amount, external_reference: "onix-" + quote.orderKey,
        payer: { email: "test_payer@example.com" } };
      const body = quote.method === "pix" ? {
        ...common, processing_mode: "automatic", payer: { ...common.payer, first_name: "APRO" },
        transactions: { payments: [{ amount, expiration_time: "PT30M", payment_method: { id: "pix", type: "bank_transfer" } }] },
      } : {
        ...common, processing_mode: "manual", expiration_time: "PT30M",
        items: [{ title: "TESTE Ônix • " + quote.lineTitle.slice(0,100), unit_price: amount, quantity: 1 }],
        config: {
          online: { success_url: url.href, failure_url: url.href, pending_url: url.href, auto_return: "all" },
          payment_method: { max_installments: 1, not_allowed_types: ["account_money","debit_card","prepaid_card","ticket","bank_transfer"] },
        },
      };
      const o = await request<GatewayResponse>(API, body, quote.orderKey);
      const hasPixSandboxTicket = /^https:\/\/www\.mercadopago\.com\.br\/sandbox\/payments\//.test(
        (o.transactions?.payments?.[0]?.payment_method as { ticket_url?: string } | undefined)?.ticket_url ?? "",
      );
      if (!o.id || !ORDER_ID.test(o.id) || (!o.id.startsWith("ORDTST") && (quote.method !== "pix" || !hasPixSandboxTicket))
        || String(o.user_id) !== sellerId || o.external_reference !== common.external_reference
        || o.live_mode === true || cents(o.total_amount) !== quote.cents || (o.currency == null ? o.country_code !== "BRA" : o.currency !== "BRL")) {
        throw new Error("provider_order_unverified");
      }
      // A POST response may supply payment instructions, but not final status.
      return { orderId: o.id, instructions: checkoutInstructions(o, quote.method) };
    },
    async read(expected: Omit<ExpectedOrder, "mode" | "verifiedSellerId">) {
      if (!ORDER_ID.test(expected.gatewayId)) throw new Error("invalid_order");
      const order = await request<GatewayResponse>(API + "/" + expected.gatewayId);
      const result = evaluateProviderOrder(order, { ...expected, verifiedSellerId: sellerId, mode: "sandbox" });
      return { result, instructions: result === "pending" ? checkoutInstructions(order, expected.method) : null };
    },
  };
}

// The production connection can be verified independently of charging. This
// adapter is intentionally GET-only: there is no method that creates an order.
export async function productionReadGateway(accessToken: string, expectedSellerId: string, transport: typeof fetch = fetch) {
  if (!accessToken || accessToken !== accessToken.trim() || accessToken.startsWith("TEST-")) {
    throw new Error("production_token_missing_or_invalid");
  }
  const get = async <T>(url: string): Promise<T> => {
    const res = await transport(url, { method: "GET", redirect: "error", signal: AbortSignal.timeout(12000),
      headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" } });
    if (!res.ok) throw new Error("production_provider_unavailable");
    return await res.json() as T;
  };
  const seller = await get<{ id?: string | number; tags?: string[]; site_id?: string }>("https://api.mercadolibre.com/users/me");
  const sellerId = String(seller.id);
  if (!Array.isArray(seller.tags) || seller.tags.includes("test_user") || seller.site_id !== "MLB" ||
      !/^\d{1,24}$/.test(sellerId) || (expectedSellerId && expectedSellerId !== sellerId)) {
    throw new Error("production_seller_not_verified");
  }
  return {
    sellerPinned: expectedSellerId === sellerId,
    async read(expected: Omit<ExpectedOrder, "mode" | "verifiedSellerId">) {
      if (expectedSellerId !== sellerId || !/^ORD[A-Z0-9]{26}$/.test(expected.gatewayId)) {
        throw new Error("production_order_verification_unavailable");
      }
      const order = await get<GatewayOrder>(API + "/" + expected.gatewayId);
      return { result: evaluateProviderOrder(order, { ...expected, mode: "live", verifiedSellerId: sellerId }) };
    },
  };
}
