import type { CheckoutMethod } from "./checkoutQuote.ts";

export type OrderStatus = "pending" | "paid" | "closed" | "payment_review";
type Payment = {
  status?: string; status_detail?: string; amount?: string; paid_amount?: string;
  payment_method?: { id?: string; type?: string };
};
export interface GatewayOrder {
  id?: string;
  user_id?: string | number;
  external_reference?: string;
  currency?: string;
  country_code?: string;
  live_mode?: boolean;
  total_amount?: string;
  total_paid_amount?: string;
  status?: string;
  transactions?: { payments?: Payment[] };
}

export interface ExpectedOrder {
  // Persisted, immutable values from the checkout (not browser or webhook JSON).
  gatewayId: string;
  externalReference: string;
  verifiedSellerId: string;
  totalCents: number;
  method: CheckoutMethod;
  mode: "sandbox" | "live";
}

export function cents(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(String(value));
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : null;
}

// Pass only a server-to-server GET response from the pinned Mercado Pago
// origin with the corresponding environment's verified seller credential.
export function evaluateProviderOrder(o: GatewayOrder, e: ExpectedOrder): OrderStatus {
  const id = o.id ?? "";
  const idMatchesMode = e.mode === "live"
    ? /^ORD[A-Z0-9]{26}$/.test(id)
    : /^ORDTST[A-Z0-9]{26}$/.test(id) || (e.method === "pix" && /^ORD[A-Z0-9]{26}$/.test(id));
  if (!idMatchesMode || id !== e.gatewayId || !e.externalReference || o.external_reference !== e.externalReference ||
      !/^\d+$/.test(e.verifiedSellerId) || String(o.user_id) !== e.verifiedSellerId ||
      (o.currency == null ? o.country_code !== "BRA" : o.currency !== "BRL") ||
      (o.country_code != null && o.country_code !== "BRA") ||
      (o.live_mode != null && o.live_mode !== (e.mode === "live")) ||
      !Number.isSafeInteger(e.totalCents) || e.totalCents <= 0 ||
      cents(o.total_amount) !== e.totalCents) return "payment_review";
  const payments = o.transactions?.payments ?? [];
  if (!Array.isArray(payments) || payments.some(p => !p || typeof p !== "object")) return "payment_review";
  const reversed = new Set(["refunded", "partially_refunded", "charged_back", "in_mediation"]);
  if (reversed.has(o.status ?? "") || payments.some(p => reversed.has(p.status ?? "") || reversed.has(p.status_detail ?? ""))) {
    return "payment_review";
  }
  const approved = payments.filter(p => ["processed", "approved"].includes(p.status ?? "") && p.status_detail === "accredited");
  if (o.status === "processed") {
    if (approved.length !== 1) return "payment_review";
    const tx = approved[0];
    const pm = tx.payment_method;
    if ((e.method === "pix" && (pm?.id !== "pix" || pm.type !== "bank_transfer")) ||
        (e.method === "credit" && pm?.type !== "credit_card") ||
        cents(tx.amount) !== e.totalCents ||
        (tx.paid_amount != null && cents(tx.paid_amount) !== e.totalCents) ||
        (o.total_paid_amount != null && cents(o.total_paid_amount) !== e.totalCents)) return "payment_review";
    return "paid";
  }
  if (approved.length || (cents(o.total_paid_amount) ?? 0) > 0) return "payment_review";
  if (["expired", "canceled", "cancelled"].includes(o.status ?? "")) return "closed";
  // A card decline alone is not proof that the payment link can never settle.
  return "pending";
}

const enc = new TextEncoder();
export async function validOrderWebhook(req: Request, signingSecret: string, atMs = Date.now()) {
  const url = new URL(req.url);
  const ids = url.searchParams.getAll("data.id");
  const topics = url.searchParams.getAll("type");
  const header = req.headers.get("x-signature");
  const requestId = req.headers.get("x-request-id");
  if (req.method !== "POST" || ids.length !== 1 || topics.length !== 1 || topics[0] !== "order" ||
      !/^ORD(?:TST)?[A-Z0-9]{26}$/i.test(ids[0]) || !signingSecret || !header ||
      !requestId || !/^[\w-]{1,160}$/.test(requestId)) return null;
  const fields = new Map<string, string>();
  for (const p of header.split(",")) {
    const m = /^\s*(ts|v1)=([^\s,]+)\s*$/.exec(p);
    if (!m || fields.has(m[1])) return null;
    fields.set(m[1], m[2]);
  }
  const ts = fields.get("ts") ?? "", sig = fields.get("v1") ?? "";
  if (!/^(?:\d{10}|\d{13})$/.test(ts) || !/^[a-fA-F0-9]{64}$/.test(sig) ||
      Math.abs(atMs - Number(ts) * (ts.length === 10 ? 1000 : 1)) > 300_000) return null;
  const key = await crypto.subtle.importKey("raw", enc.encode(signingSecret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const raw = Uint8Array.from(sig.match(/../g)!, part => parseInt(part, 16));
  const verified = await crypto.subtle.verify("HMAC", key, raw, enc.encode(`id:${ids[0].toLowerCase()};request-id:${requestId};ts:${ts};`));
  return verified ? ids[0].toUpperCase() : null;
}

export function reconcileCheckout(current: OrderStatus, result: OrderStatus, holdStillValid: boolean): OrderStatus {
  if (current === "payment_review") return current;
  if (current === "paid") return result === "payment_review" || result === "closed" ? "payment_review" : current;
  if (current === "closed") return result === "paid" || result === "payment_review" ? "payment_review" : current;
  if (result === "paid" && !holdStillValid) return "payment_review";
  return result;
}
