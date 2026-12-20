import { CENTRAL_PIER_CRUISE_DATES } from "./centralPierDates.ts";
import { isTravelDate, TOUR_CAPACITIES } from "./tourAvailability.ts";

export type CheckoutMethod = "pix" | "credit";
export type PricingRule = "standard" | "lunch" | "package";
export type Discount = { type: "fixed"; cents: number } |
  { type: "percentage"; basisPoints: number } |
  { type: "qr20"; tableCents: number };

// This input is internal. Catalog, pricing rule, tour keys, discount and stock
// must be resolved by the server, never copied from the request.
export interface CheckoutFare {
  tourKeys: string[];
  date: string;
  adults: number;
  childAges: number[];
  baseCents: number;
  method: CheckoutMethod;
  pricing: PricingRule;
  discount?: Discount;
}

const integer = (n: number, min: number, max: number) =>
  Number.isSafeInteger(n) && n >= min && n <= max;

export function isExcludedCheckoutTour(tourKey: string) {
  return /(?:^|[_-])lancha(?:$|[_-])/i.test(tourKey);
}

// Explicitly matched to structured reservation forms. A new CMS listing
// remains a WhatsApp pre-reservation until its fare and inventory are reviewed.
const inventoryTours = new Set(["escuna", "catamara", "buggy", "mergulho", "jardineira", "arraial", "cabofrio"]);

export const requiresCheckoutSlot = (key: unknown): key is string =>
  typeof key === "string" && inventoryTours.has(key);
export const isConfiguredCheckoutTour = (key: unknown): key is string =>
  key === "almoco" || requiresCheckoutSlot(key);

export function quoteCheckout(input: CheckoutFare) {
  const { tourKeys, date, adults, childAges, baseCents, method, pricing, discount } = input;
  const people = adults + childAges.length;
  if (!tourKeys.length || tourKeys.length > 12 || new Set(tourKeys).size !== tourKeys.length ||
      tourKeys.some(k => !/^[a-z0-9_-]{1,80}$/.test(k) || isExcludedCheckoutTour(k)) ||
      !isTravelDate(date) || !integer(adults, 1, 100) || !integer(people, 1, 100) ||
      childAges.some(n => !integer(n, 0, 17)) || !integer(baseCents, 1, 10_000_000) ||
      !["pix", "credit"].includes(method) || !["standard", "lunch", "package"].includes(pricing) ||
      (pricing !== "package" && tourKeys.length !== 1) ||
      (pricing !== "standard" && discount)) throw new Error("invalid_fare");

  // Integer half-cent units keep group arithmetic exact until the same
  // rounding points as StandardForm. Everyone who travels occupies a seat.
  const full = adults + childAges.filter(a => a > 10).length;
  const half = childAges.filter(a => a >= 6 && a <= 10).length;
  const halfUnits = pricing === "standard" ? 2 * full + half : 2 * (pricing === "lunch" ? people : adults);
  let faceCents = Math.round(baseCents * halfUnits / 2);
  let fareCents = faceCents;
  if (discount?.type === "qr20") {
    if (!integer(discount.tableCents, baseCents, 10_000_000) || Math.round(discount.tableCents * 0.8) >= baseCents) {
      throw new Error("invalid_discount");
    }
    faceCents = Math.round(discount.tableCents * halfUnits / 2);
    fareCents = Math.round(discount.tableCents * halfUnits * 0.4);
  } else if (discount?.type === "percentage") {
    if (!integer(discount.basisPoints, 1, 10_000)) throw new Error("invalid_discount");
    fareCents = Math.round(baseCents * halfUnits * (10_000 - discount.basisPoints) / 20_000);
  } else if (discount?.type === "fixed") {
    if (!integer(discount.cents, 1, 10_000_000)) throw new Error("invalid_discount");
    fareCents = Math.max(0, Math.round(baseCents * halfUnits / 2 - Math.round(Math.min(baseCents, discount.cents) * halfUnits / 2)));
  }
  const cardFareCents = pricing === "lunch" ? Math.round(baseCents * 110 / 100) * people : Math.round(fareCents * 110 / 100);
  const centralRate = tourKeys.includes("catamara") ? 1000 : tourKeys.includes("escuna") ? 500 : 0;
  const centralPierCents = CENTRAL_PIER_CRUISE_DATES.has(date)
    ? centralRate * (adults + childAges.filter(a => a >= 5).length) : 0;
  const regionalPierCents = pricing === "standard" && tourKeys[0] === "cabofrio" ? people * 1500 : 0;
  const jardineiraCents = pricing === "standard" && ["arraial", "cabofrio"].includes(tourKeys[0]) ? people * 1000 : 0;
  const feesCents = centralPierCents + regionalPierCents + jardineiraCents;
  const totalCents = (method === "credit" ? cardFareCents : fareCents) + feesCents;
  return { totalCents, fareCents, cardFareCents, faceCents, discountCents: faceCents - fareCents,
    people, centralPierCents, regionalPierCents, jardineiraCents, feesCents };
}

// null = not verified; zero = verified sold out. Do not turn unknown into
// stock. Dining is exempt from seat caps, not from the CMS active-price check.
export function checkoutAvailability(
  tours: readonly { key: string; unboundedDining?: boolean; confirmedRemaining: number | null }[], people: number,
): "excluded" | "sold_out" | "confirm_with_operator" | "available" {
  if (!tours.length || !integer(people, 1, 100) || tours.some(t => !isConfiguredCheckoutTour(t.key))) return "excluded";
  let waiting = false;
  for (const t of tours) {
    if (t.key === "almoco" && t.unboundedDining) continue;
    const max = TOUR_CAPACITIES[t.key as keyof typeof TOUR_CAPACITIES] ?? 1000;
    if (t.confirmedRemaining === null || !integer(t.confirmedRemaining, 0, max)) waiting = true;
    else if (t.confirmedRemaining < people) return "sold_out";
  }
  return waiting ? "confirm_with_operator" : "available";
}
