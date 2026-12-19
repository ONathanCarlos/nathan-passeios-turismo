// Receipts contain IDs only. A channel transport must resolve the destination
// privately, recheck the order state, and deduplicate on stableEventId.
export type CheckoutNotice = {
  order_id: string;
  event: "admin_paid" | "customer_paid" | "admin_payment_review";
  dispatch_attempts: number;
};
export type NoticeStore = {
  claim(lease: string, limit: number): Promise<CheckoutNotice[]>;
  finish(notice:CheckoutNotice, lease: string, accepted: boolean):Promise<boolean>;
};
export type NoticeTransport = (notice: CheckoutNotice, stableEventId: string) => Promise<"accepted"|"retry">;

export async function drainCheckoutNotices(db: NoticeStore, send: NoticeTransport, limit=10) {
  const lease = crypto.randomUUID();
  const batch = await db.claim(lease, limit);
  const results = await Promise.allSettled(batch.map(async notice => {
    let delivered = false;
    try {
      delivered = await send(notice, `onix:${notice.order_id}:${notice.event}`) === "accepted";
    } catch { /* timeouts are deliberate retries with the same event id */ }
    const marked = await db.finish(notice, lease, delivered);
    return delivered && marked;
  }));
  const accepted = results.filter(r=>r.status==="fulfilled"&&r.value).length;
  return {claimed:batch.length,accepted,retry:batch.length-accepted};
}


export function checkoutAndroidNotice(n: CheckoutNotice) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(n.order_id)) return null;
  if (n.event==="admin_paid") return {kind:"payment_paid",id:n.order_id} as const;
  if (n.event==="admin_payment_review") return {kind:"payment_review",id:n.order_id} as const;
  return null;
}
