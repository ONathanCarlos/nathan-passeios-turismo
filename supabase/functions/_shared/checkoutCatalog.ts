import { cents } from "./checkoutOrder.ts";
import { isConfiguredCheckoutTour, quoteCheckout, type CheckoutMethod, type Discount, type PricingRule } from "./checkoutQuote.ts";

export type CatalogTour = { key: string; ativo: boolean; preco: number | string };
export type CatalogPackage = { key: string; ativo: boolean; preco: number | string; tour_keys: string[] };
export type PromoRow = { key: string; ativo: boolean; percentual: number; regra: unknown };
const fixed = { ADM5: 500, ADM10: 1000, ADM15: 1500, ADM20: 2000, ADM25: 2500, ADM30: 3000 } as const;

export function resolveCatalogPurchase(input: {
  items: readonly { tour_key: string; data_viagem: string }[];
  tours: readonly CatalogTour[];
  package?: CatalogPackage | null;
  savedDate: string; savedPeople: number; savedAdults: number;
  savedCoupon: string | null;
  ages: number[]; method: CheckoutMethod; shownCents: number;
  qr?: PromoRow | null; verifiedCouponPct?: number;
}) {
  const keys = input.items.map(item => item.tour_key);
  if (!keys.length || input.items.some(i => i.data_viagem !== input.savedDate) || keys.some(key => !isConfiguredCheckoutTour(key))) throw new Error("purchase_unavailable");
  const tours = keys.map(key => input.tours.find(t => t.key === key && t.ativo));
  if (tours.some(t => !t)) throw new Error("purchase_unavailable");
  const pack = input.package;
  if ((pack && (!pack.ativo || pack.tour_keys.length !== keys.length || pack.tour_keys.some((k, i) => k !== keys[i]))) ||
      (!pack && keys.length !== 1)) throw new Error("purchase_unavailable");

  // CMS-only tours need verified structured form and pricing rules before being
  // registered here. Do not infer a checkout rule from their marketing title.
  const pricing: PricingRule = pack ? "package" : keys[0] === "almoco" ? "lunch" : "standard";
  const baseCents = cents(pack ? pack.preco : tours[0]?.preco);
  if (!baseCents) throw new Error("price_unavailable");
  if (input.savedPeople !== input.savedAdults + input.ages.length ||
      (pricing === "lunch" && input.savedPeople > 8) ||
      (pricing === "standard" && keys[0] === "mergulho" && input.ages.length)) throw new Error("invalid_party");
  let discount: Discount | undefined;
  if (input.qr && input.savedCoupon) throw new Error("discount_unverified");
  if (input.qr) {
    const { ativo, key, percentual, regra } = input.qr;
    if (!ativo || pack || pricing === "lunch") throw new Error("discount_unverified");
    if (key === "qr20" && percentual === 20) {
      const r = regra as { tourKeys?: unknown[]; tablePrices?: Record<string, number> } | null;
      const unit = cents(r?.tablePrices && Object.prototype.hasOwnProperty.call(r.tablePrices, keys[0]) ? r.tablePrices[keys[0]] : undefined);
      if (!unit || !Array.isArray(r?.tourKeys) || !r.tourKeys.includes(keys[0])) throw new Error("discount_unverified");
      discount = { type: "qr20", tableCents: unit };
    } else if ([5,10].includes(percentual) && (key === `qr${percentual}` || key === `qr${percentual}-${keys[0]}`)) {
      discount = { type: "percentage", basisPoints: percentual * 100 };
    } else throw new Error("discount_unverified");
  } else if (input.savedCoupon) {
    const n = fixed[input.savedCoupon as keyof typeof fixed];
    if (Object.prototype.hasOwnProperty.call(fixed, input.savedCoupon) && n) discount = { type: "fixed", cents: n };
    else if (input.verifiedCouponPct != null) {
      discount = { type: "percentage", basisPoints: Math.round(input.verifiedCouponPct * 100) };
    } else throw new Error("discount_unverified");
  }

  const quote = quoteCheckout({ tourKeys: keys, date: input.savedDate, adults: input.savedAdults, childAges: input.ages,
    baseCents, method: input.method, pricing, discount });
  // A stale or unexpected total goes back to review. Never charge a different
  // amount than the customer just agreed to, even if the new price is lower.
  if (quote.totalCents !== input.shownCents || quote.totalCents < 100) throw new Error("price_changed_review");
  return { ...quote, keys, pricing };
}
