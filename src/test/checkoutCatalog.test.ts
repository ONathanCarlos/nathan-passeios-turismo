import { describe, expect, it } from "vitest";
import { resolveCatalogPurchase } from "../../supabase/functions/_shared/checkoutCatalog";

const basic = {
  items: [{ tour_key: "escuna", data_viagem: "2027-01-04" }],
  tours: [{ key: "escuna", ativo: true, preco: "70.00" }],
  savedDate: "2027-01-04", savedPeople: 1, savedAdults: 1,
  savedCoupon: null, ages: [], method: "pix" as const, shownCents: 7000,
};

describe("authoritative checkout catalog", () => {
  it("refuses stale or manipulated preview prices", () => {
    expect(resolveCatalogPurchase(basic).totalCents).toBe(7000);
    expect(() => resolveCatalogPurchase({ ...basic, shownCents: 1 })).toThrow("price_changed_review");
    expect(() => resolveCatalogPurchase({ ...basic, tours: [{ ...basic.tours[0], preco: 77 }] })).toThrow("price_changed_review");
  });
  it("refuses incorrect counts, package contents and inactive tours", () => {
    expect(() => resolveCatalogPurchase({ ...basic, savedPeople: 2 })).toThrow("invalid_party");
    expect(() => resolveCatalogPurchase({ ...basic, tours: [{ ...basic.tours[0], ativo: false }] })).toThrow("purchase_unavailable");
    expect(() => resolveCatalogPurchase({ ...basic, package: { key: "x", ativo: true, preco: 35, tour_keys: ["buggy"] } })).toThrow("purchase_unavailable");
  });
  it("resolves verified campaign from CMS, never the amount typed in a browser", () => {
    const qr = { key: "qr20", ativo: true, percentual: 20, regra: { tourKeys: ["escuna"], tablePrices: { escuna: 80 } } };
    expect(resolveCatalogPurchase({ ...basic, qr, shownCents: 6400 }).totalCents).toBe(6400);
    expect(() => resolveCatalogPurchase({ ...basic, qr: { ...qr, ativo: false }, shownCents: 6400 })).toThrow("discount_unverified");
    expect(() => resolveCatalogPurchase({ ...basic, qr, savedCoupon: "ADM5", shownCents: 6400 })).toThrow("discount_unverified");
  });
});

describe("price and passenger coverage for the structured public catalogue", () => {
  // Independent expected totals in cents. Prices below are fixtures, not site rates.
  const cases = [
    { key: "escuna", people: 4, ages: [5, 8, 12], unit: "70.00", pix: 19500, credit: 21250 },
    { key: "catamara", people: 4, ages: [5, 8, 12], unit: "90.00", pix: 26500, credit: 28750 },
    { key: "buggy", people: 4, ages: [5, 8, 12], unit: "150.00", pix: 37500, credit: 41250 },
    { key: "arraial", people: 4, ages: [5, 8, 12], unit: "190.00", pix: 51500, credit: 56250 },
    { key: "cabofrio", people: 4, ages: [5, 8, 12], unit: "130.00", pix: 42500, credit: 45750 },
    { key: "jardineira", people: 4, ages: [5, 8, 12], unit: "55.00", pix: 13750, credit: 15125 },
    { key: "mergulho", people: 1, ages: [], unit: "280.00", pix: 28000, credit: 30800 },
    { key: "almoco", people: 4, ages: [5, 8, 12], unit: "10.25", pix: 4100, credit: 4512 },
  ];
  it.each(cases)("$key checks published rate, both methods and total party", ({key,people,ages,unit,pix,credit}) => {
    const date = "2027-01-03";
    const booking = { ...basic, savedDate: date, items: [{ tour_key: key, data_viagem: date }],
      tours: [{ key, ativo: true, preco: unit }], savedPeople: people, ages };
    expect(resolveCatalogPurchase({ ...booking, method: "pix", shownCents: pix })).toMatchObject({totalCents:pix,people});
    expect(resolveCatalogPurchase({ ...booking, method: "credit", shownCents: credit })).toMatchObject({totalCents:credit,people});
    expect(() => resolveCatalogPurchase({ ...booking, shownCents: pix - 1 })).toThrow("price_changed_review");
  });
  it.each(["lancha", "lancha-privada", "passeio-que-so-existe-no-cms", "almoco-de-exemplo"])(
    "leaves %s outside checkout even if a price exists", (key) => {
      expect(() => resolveCatalogPurchase({ ...basic, items: [{tour_key:key,data_viagem:basic.savedDate}],
        tours: [{key,ativo:true,preco:"70.00"}] })).toThrow("purchase_unavailable");
    },
  );
  it("mirrors diving's adults-only policy and lunch's max group size per form", () => {
    for (const [key, ages] of [["mergulho",[8]], ["almoco",Array(8).fill(8)]] as const) {
      expect(() => resolveCatalogPurchase({ ...basic, items: [{tour_key:key,data_viagem:basic.savedDate}],
        tours: [{key,ativo:true,preco:"70.00"}], ages:[...ages], savedPeople:ages.length+1 })).toThrow("invalid_party");
    }
  });
});
