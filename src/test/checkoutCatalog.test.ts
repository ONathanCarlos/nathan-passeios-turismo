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
