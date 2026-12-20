import type { CheckoutNotice, NoticeTransport } from "./checkoutNoticeQueue.ts";

/** Draft contract, deliberately not connected to an HTTP endpoint or scheduler. */
export type ReceiptEnvelope = Readonly<{
  orderId: string;
  /** Recheck server-side on every attempt; never accept a client assertion. */
  currentPaymentState: "paid" | "pending" | "payment_review" | "closed";
  /** Immutable checkout recipient; resolved from the private order-bound table. */
  boundEmail: string;
  /** Existing revocable bearer URL, verified against the same issuance/order. */
  voucherUrl: string;
  /** Stable creation time of the customer_paid event (not lease/attempt time). */
  eventCreatedAt: number;
}>;
type DeliveryConfig = Readonly<{
  enabled: boolean;
  /** Set only after sender verification and disabling email tracking. No fallback. */
  verifiedUntrackedSender: string;
}>;
type TransportPort = (request: Readonly<{
  endpoint: "https://api.resend.com/emails";
  idempotencyKey: string;
  body: Readonly<{ from: string; to: readonly [string]; subject: string; text: string }>;
}>) => Promise<"accepted" | "retry">;
type ResolvePaidReceipt = (orderId: string) => Promise<ReceiptEnvelope | null>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ownedSender = /^[a-z0-9][a-z0-9_.+-]{0,63}@(?:[a-z0-9-]+\.)?onixturismobuzios\.com\.br$/;
const recipient = /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i;
const voucher = /^https:\/\/onixturismobuzios\.com\.br\/v#(?:[0-9a-f]{64}|[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048])$/;
// Resend stores idempotency keys for 24 hours. No automatic API replay after
// 23h from event creation, even when an earlier provider acceptance is unknown.
const MAX_AGE_MS = 23 * 60 * 60 * 1000;

export function createCheckoutReceiptDraftTransport(
  config: DeliveryConfig,
  resolve: ResolvePaidReceipt,
  transport: TransportPort,
  now=Date.now,
): NoticeTransport {
  const from=config.verifiedUntrackedSender;
  const enabled=config.enabled === true && ownedSender.test(from);
  return async (notice: CheckoutNotice, key: string) => {
    if (!enabled || notice.event !== "customer_paid" || !uuid.test(notice.order_id) ||
        key !== `onix:${notice.order_id}:customer_paid`) return "retry";
    try {
      const receipt=await resolve(notice.order_id);
      if (!receipt || receipt.orderId!==notice.order_id || receipt.currentPaymentState!=="paid" ||
          typeof receipt.boundEmail!=="string" || receipt.boundEmail.length>200 ||
          !recipient.test(receipt.boundEmail) || !voucher.test(receipt.voucherUrl) ||
          !Number.isFinite(receipt.eventCreatedAt)) return "retry";
      const age=now()-receipt.eventCreatedAt;
      if (!Number.isFinite(age) || age<0 || age>=MAX_AGE_MS) return "retry";
      const outcome=await transport({
        endpoint:"https://api.resend.com/emails",idempotencyKey:key,
        body:{
          from,to:[receipt.boundEmail],subject:"Pagamento aprovado | Ônix Turismo Búzios",
          text:`Seu pagamento foi aprovado. Acesse o voucher da sua reserva:\n${receipt.voucherUrl}\n\nNão encaminhe este link: ele dá acesso ao voucher.`,
        },
      });
      return outcome==="accepted"?"accepted":"retry";
    } catch {
      // Provider, recipient, URL/token, and transport response are not logged
      // or returned. The queue's delivery lease handles retries.
      return "retry";
    }
  };
}
