import { describe, expect, it } from "vitest";
import { bindCheckoutSelection, type StoredCheckoutSelection } from "../../supabase/functions/_shared/checkoutSelection";
const date = "2027-01-04";
const item = (tour_key: string) => ({ tour_key, data_viagem: date });
const legacy = {
  items: [item("escuna")], reservationDate: date, adults: 2, people: 2, savedCoupon: null,
  terms: { tour_keys: ["escuna"], context: "reservation" },
  requested: { ages: [], method: "pix" },
};
const stored: StoredCheckoutSelection = {
  version: 1, date, tourKeys: ["escuna", "buggy"], adults: 2, childAges: [6, 11],
  packageKey: "escuna-buggy", qrKey: null, method: "credit",
};
const packed = {
  ...legacy, items: [item("escuna"), item("buggy")], people: 4,
  terms: { tour_keys: ["escuna", "buggy"], context: "reservation" },
  stored, requested: { ages: [6, 11], packageKey: "escuna-buggy", method: "credit" },
};

describe("server-owned checkout selection", () => {
  it("accepts exact dated party/package selection and uses stored ages", () => {
    expect(bindCheckoutSelection(packed)).toEqual({ ages: [6,11], packageKey: "escuna-buggy", qrKey: null, method: "credit" });
  });
  it("refuses order or context of terms that does not match the issued components", () => {
    expect(() => bindCheckoutSelection({...packed, terms:{...packed.terms,tour_keys:["buggy","escuna"]}})).toThrow("terms_unverified");
    expect(() => bindCheckoutSelection({...packed, terms:{...packed.terms,context:"cms_inquiry"}})).toThrow("terms_unverified");
    expect(() => bindCheckoutSelection({...packed, terms:null})).toThrow("terms_unverified");
  });
  it("rejects a changed age, method or same-content package ID", () => {
    for (const patch of [{ ages:[0,11] }, { packageKey:"changed" }, { packageKey:undefined }, { method:"pix" }]) {
      expect(() => bindCheckoutSelection({...packed, requested:{...packed.requested,...patch}})).toThrow("selection_unverified");
    }
  });
  it("rejects an absent or malformed snapshot rather than treating it as permission", () => {
    expect(() => bindCheckoutSelection({...packed,stored:undefined})).toThrow("selection_unverified");
    expect(() => bindCheckoutSelection({...packed,stored:{...stored,qrKey:undefined}})).toThrow("selection_unverified");
    expect(() => bindCheckoutSelection({...packed,stored:{...stored,date:"2027-01-05"}})).toThrow("selection_unverified");
  });
  it("allows a verified QR campaign but never replaces it from a newer client payload", () => {
    const qr = { ...legacy, stored: { version:1,date,tourKeys:["escuna"],adults:2,childAges:[],packageKey:null,qrKey:"qr20",method:"pix" },
      requested:{ages:[],method:"pix",qrKey:"qr20"} };
    expect(bindCheckoutSelection(qr).qrKey).toBe("qr20");
    expect(() => bindCheckoutSelection({...qr,requested:{...qr.requested, qrKey:"qr10"}})).toThrow("selection_unverified");
  });
  it("permits the legacy plain adult fallback only when explicitly enabled", () => {
    expect(() => bindCheckoutSelection(legacy)).toThrow("selection_unverified");
    expect(bindCheckoutSelection({...legacy,allowLegacyAdultQuote:true}).method).toBe("pix");
    expect(() => bindCheckoutSelection({...packed,stored:undefined,allowLegacyAdultQuote:true})).toThrow("selection_unverified");
    expect(() => bindCheckoutSelection({...legacy,allowLegacyAdultQuote:true,people:3,requested:{...legacy.requested,ages:[5]}})).toThrow("selection_unverified");
    expect(() => bindCheckoutSelection({...legacy,allowLegacyAdultQuote:true,requested:{...legacy.requested,qrKey:"qr10"}})).toThrow("selection_unverified");
    expect(() => bindCheckoutSelection({...legacy,allowLegacyAdultQuote:true,savedCoupon:"ADM5"})).toThrow("selection_unverified");
  });
  it("preserves the sole canonical lunch exception and excludes any Lancha", () => {
    expect(bindCheckoutSelection({...legacy,items:[item("almoco")],terms:null,allowLegacyAdultQuote:true}).ages).toEqual([]);
    expect(() => bindCheckoutSelection({...legacy,items:[item("lancha-privada")],allowLegacyAdultQuote:true})).toThrow("selection_unverified");
  });
});
