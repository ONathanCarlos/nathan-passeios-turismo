// Pure, shared checkout rules. All amounts are integer BRL centavos.
export type Method = "pix" | "credit";
export type CheckoutState = "review" | "releasing" | "pending" | "paid" | "closed" | "payment_review";
export const TERM = "online-escuna-test-v1";
export const LIVE_PROJECT = "tznharvftwgjpkqmxleb";
export const uuid = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
export const proof = (x: unknown): x is string => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
export const isMethod = (x: unknown): x is Method => x === "pix" || x === "credit";
export const mpOrderId = (s: unknown): s is string => typeof s === "string" && /^ORD(?:TST)?[A-Z0-9]{26}$/.test(s);
export const validEmail = (s: string) => s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const parseCents = (s: unknown): number | null => {
  if (typeof s !== "string" && typeof s !== "number") return null;
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(String(s));
  return m ? Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0")) : null;
};
export const quote = (base: number, adults: number, ages: number[], method: Method, central: boolean) => {
  const tour = adults * base + ages.filter(a => a >= 6).length * Math.round(base / 2);
  return (method === "credit" ? Math.round(tour * 110 / 100) : tour)
    + (central ? 500 * (adults + ages.filter(a => a >= 5).length) : 0);
};
export const reference = (id: string) => "onix-test-" + id;
export const officialCheckout = (input: unknown): string | null => {
  if (typeof input !== "string" || input.length > 2048) return null;
  try {
    const u = new URL(input);
    return u.origin === "https://www.mercadopago.com.br" && !u.username && !u.password
      && /^\/(checkout|sandbox)\//.test(u.pathname) ? u.href : null;
  } catch { return null; }
};
export type Order = {
  id?: string; user_id?: string | number; external_reference?: string; currency?: string; country_code?: string; live_mode?: boolean;
  total_amount?: string; total_paid_amount?: string; checkout_url?: string; status?: string;
  transactions?: { payments?: { status?: string; status_detail?: string; amount?: string; paid_amount?: string;
    payment_method?: { id?: string; type?: string; ticket_url?: string; qr_code?: string; qr_code_base64?: string } }[] };
};
export type OrderExpectation = {id:string; orderId:string; amount:number; method:Method; seller:string; sandboxEvidence?: boolean};
export type PaymentUI = { cardUrl: string | null; pixCode: string | null; pixImage: string | null; sandboxEvidence: boolean };
export function verifyOrder(o: Order, e: OrderExpectation) {
  if (!mpOrderId(o.id) || o.id !== e.orderId || o.external_reference !== reference(e.id)
    || String(o.user_id) !== e.seller || !(o.currency === "BRL" || (o.currency == null && o.country_code === "BRA"))
    || o.live_mode === true || parseCents(o.total_amount) !== e.amount) throw Error("order_mismatch");
  const pm = o.transactions?.payments?.[0]?.payment_method;
  const ticket = officialCheckout(pm?.ticket_url);
  const sandboxEvidence = !!e.sandboxEvidence || !!(ticket && new URL(ticket).pathname.startsWith("/sandbox/payments/"));
  if (!o.id.startsWith("ORDTST") && (e.method !== "pix" || !sandboxEvidence)) throw Error("order_not_sandbox");
  const finals = (o.transactions?.payments ?? []).filter(p =>
    ["processed","approved"].includes(p.status ?? "") && p.status_detail === "accredited");
  const accredited = finals[0];
  let result: "paid" | "closed" | "review" | "pending" = "pending";
  if (["refunded","charged_back"].includes(o.status ?? "")) result = "review";
  else if (o.status === "processed") {
    if (finals.length !== 1 || accredited.payment_method?.type !== (e.method === "pix" ? "bank_transfer" : "credit_card")
      || (e.method === "pix" && accredited.payment_method.id !== "pix")
      || parseCents(accredited.paid_amount ?? accredited.amount) !== e.amount
      || (o.total_paid_amount != null && parseCents(o.total_paid_amount) !== e.amount)) result = "review";
    else result = "paid";
  } else if (finals.length) result = "review";
  else if (["expired","canceled","cancelled"].includes(o.status ?? "")) result = "closed";
  const ui: PaymentUI = {
    cardUrl: e.method === "credit" ? officialCheckout(o.checkout_url) : null,
    pixCode: e.method === "pix" && typeof pm?.qr_code === "string" && /^[ -~]{10,1000}$/.test(pm.qr_code) ? pm.qr_code : null,
    pixImage: e.method === "pix" && typeof pm?.qr_code_base64 === "string" && /^iVBORw0KGgo[A-Za-z0-9+/=]{10,150000}$/.test(pm.qr_code_base64) ? pm.qr_code_base64 : null,
    sandboxEvidence,
  };
  return { result, ui };
}
export const paidMessage = (id: string, day: string) => "Reserva de teste Ônix • Escuna • " + day + " • " + id.slice(0, 8) + " • pagamento verificado.";
