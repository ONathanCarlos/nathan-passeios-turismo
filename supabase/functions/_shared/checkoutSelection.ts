// Snapshot owned by the reservation service, never constructed from checkout POST data.
export type StoredCheckoutSelection = {
  version: 1;
  date: string;
  tourKeys: string[];
  adults: number;
  childAges: number[];
  packageKey: string | null;
  qrKey: string | null;
  method: "pix" | "credit";
};
type Terms = { tour_keys: unknown; context?: string };
type CheckoutSelection = {
  ages?: unknown; packageKey?: unknown; qrKey?: unknown; method?: unknown;
};
type BindingResult = {
  ages: number[];
  packageKey: string | null;
  qrKey: string | null;
  method: "pix" | "credit";
};
const KEY = /^[a-z0-9_-]{1,120}$/;
const QR = /^qr(?:5|10|20)(?:-[a-z0-9_-]{1,80})?$/;
const exact = (left: readonly unknown[], right: readonly unknown[]) =>
  left.length === right.length && left.every((value, index) => value === right[index]);
const realAge = (age: unknown): age is number => typeof age === "number" && Number.isInteger(age) && age >= 0 && age <= 17;
const method = (x: unknown): x is "pix" | "credit" => x === "pix" || x === "credit";
const optionalKey = (raw: unknown, pattern: RegExp): string | null => {
  if (raw == null) return null;
  if (typeof raw !== "string" || !pattern.test(raw)) throw Error("selection_unverified");
  return raw;
};

export function bindCheckoutSelection(input: {
  // From the server's verified issued voucher and reservation, not the request.
  items: readonly {tour_key: string; data_viagem: string}[];
  reservationDate: string;
  adults: number;
  people: number;
  savedCoupon: string | null;
  terms: Terms | null;
  // Read only an insert-once, service-role-owned snapshot for this issuance.
  // Undefined reflects that older reservations have no such snapshot.
  stored?: unknown;
  requested: CheckoutSelection;
  // Migration aid for an independently repriced, undiscounted adult single
  // tour or literal almoço. Leave disabled for customer production checkout.
  allowLegacyAdultQuote?: boolean;
}): BindingResult {
  const keys = input.items.map(i => i.tour_key);
  if (keys.length < 1 || keys.length > 12 || keys.some(key => !KEY.test(key) || /(^|[_-])lancha($|[_-])/i.test(key)) ||
    new Set(keys).size !== keys.length || input.items.some(i => i.data_viagem !== input.reservationDate) ||
    !Number.isInteger(input.adults) || !Number.isInteger(input.people) || input.adults < 1 || input.people < input.adults || input.people > 100) {
    throw Error("selection_unverified");
  }
  const requestedPackage = optionalKey(input.requested.packageKey, KEY);
  const requestedQr = optionalKey(input.requested.qrKey, QR);
  const requestedAges = input.requested.ages;
  const requestedMethod = input.requested.method;
  if (!Array.isArray(requestedAges) || !requestedAges.every(realAge) ||
      requestedAges.length !== input.people - input.adults || !method(requestedMethod)) throw Error("selection_unverified");

  const dining = keys.length === 1 && keys[0] === "almoco" && requestedPackage === null;
  if (!dining && (input.terms?.context !== "reservation" ||
      !Array.isArray(input.terms.tour_keys) || !exact(input.terms.tour_keys, keys))) throw Error("terms_unverified");
  if (input.stored == null) {
    // Do not guess ages from guest count, campaign from final price, or
    // package from its components. Keep WhatsApp available without a charge.
    if (!input.allowLegacyAdultQuote || keys.length !== 1 || requestedPackage || requestedQr || input.savedCoupon !== null || requestedAges.length) {
      throw Error("selection_unverified");
    }
    return { ages: [], packageKey: null, qrKey: null, method: requestedMethod };
  }
  if (typeof input.stored !== "object" || Array.isArray(input.stored)) throw Error("selection_unverified");
  const fact = input.stored as Partial<StoredCheckoutSelection>;
  // Require explicit nulls on a v1 snapshot. Missing fields are not consent
  // to substitute another campaign/package/party selection.
  if (fact.version !== 1 || fact.date !== input.reservationDate || !Array.isArray(fact.tourKeys) || !exact(fact.tourKeys, keys) ||
      fact.adults !== input.adults || !Array.isArray(fact.childAges) || !fact.childAges.every(realAge) ||
      !exact(fact.childAges, requestedAges) || !method(fact.method) || fact.method !== requestedMethod ||
      fact.packageKey !== requestedPackage || fact.qrKey !== requestedQr ||
      (!fact.packageKey && keys.length !== 1) || (fact.packageKey && fact.qrKey) || (dining && fact.qrKey)) throw Error("selection_unverified");
  return { ages: [...fact.childAges], packageKey: requestedPackage, qrKey: requestedQr, method: fact.method };
}
