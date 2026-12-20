import { describe, expect, it, vi } from "vitest";
import { allowCheckoutReviewCapture, prepareCheckoutReview } from "../../supabase/functions/_shared/checkoutReviewCapture";

const date="2027-01-04";
const review={
  raw:{version:1,date,tourKeys:["escuna"],adults:1,childAges:[7],packageKey:null,qrKey:null,method:"pix"},
  route:"terms" as const, reservation:{data_viagem:date,passageiros:1,cupom_aplicado:null,valor_com_desconto:105},
  people:2, terms:{tour_keys:["escuna"]},
};
function fixture(tours=[{key:"escuna",ativo:true,preco:"70.00"}]) {
  const from=vi.fn(()=>({select:()=>({in:async()=>({data:tours,error:null})})}));
  return {from} as unknown as Parameters<typeof prepareCheckoutReview>[0];
}
describe("isolated review capture",()=>{
  it("only uses explicitly pinned isolated environment and origin",()=>{
    const settings:Record<string,string>={
      ONIX_CHECKOUT_ENABLE:"sandbox-only",ONIX_CHECKOUT_CAPTURE_REVIEW:"isolated-review-v1",
      ONIX_CHECKOUT_STAGING_ORIGIN:"https://review.example.test",
      SUPABASE_URL:"https://db.example.test",ONIX_CHECKOUT_STAGING_DB:"https://db.example.test",
    };
    const allowed=(overrides:Record<string,string>={},origin=settings.ONIX_CHECKOUT_STAGING_ORIGIN)=>allowCheckoutReviewCapture(k=>({...settings,...overrides})[k],origin);
    expect(allowed()).toBe(true);
    expect(allowed({ONIX_CHECKOUT_ENABLE:"production-reconcile-only"})).toBe(false);
    expect(allowed({ONIX_CHECKOUT_CAPTURE_REVIEW:""})).toBe(false);
    expect(allowed({ONIX_CHECKOUT_STAGING_DB:"https://other.example.test"})).toBe(false);
    expect(allowed({ONIX_CHECKOUT_STAGING_ORIGIN:"https://onixturismobuzios.com.br"},"https://onixturismobuzios.com.br")).toBe(false);
    expect(allowed({ONIX_CHECKOUT_STAGING_ORIGIN:"https://onixturismo.lovable.app"},"https://onixturismo.lovable.app")).toBe(false);
    const prod="https://tznharvftwgjpkqmxleb.supabase.co";
    expect(allowed({SUPABASE_URL:prod,ONIX_CHECKOUT_STAGING_DB:prod})).toBe(false);
    expect(allowed({},"https://other.example.test")).toBe(false);
  });
  it("accepts first evidence only with exact route, party, and server-recalculated price",async()=>{
    expect(await prepareCheckoutReview(fixture(),review)).toEqual(review.raw);
    expect(await prepareCheckoutReview(fixture(),{...review,raw:{...review.raw,tourKeys:["buggy"]}})).toBeNull();
    expect(await prepareCheckoutReview(fixture(),{...review,raw:{...review.raw,childAges:[5]}})).toBeNull();
    expect(await prepareCheckoutReview(fixture(),{...review,reservation:{...review.reservation,valor_com_desconto:104.99}})).toBeNull();
    expect(await prepareCheckoutReview(fixture([{key:"escuna",ativo:false,preco:"70.00"}]),review)).toBeNull();
  });
  it("uses canonical lunch rate for all diners and never guesses costs for a different CMS product",async()=>{
    const lunch={...review,route:"lunch" as const, terms:undefined,raw:{...review.raw,tourKeys:["almoco"],adults:3,childAges:[],method:"credit"},
      reservation:{...review.reservation,passageiros:3,valor_com_desconto:33.84},people:3};
    const db=fixture([{key:"almoco",ativo:true,preco:"10.25"}]);
    expect(await prepareCheckoutReview(db,lunch)).toEqual(lunch.raw);
    expect(await prepareCheckoutReview(db,{...lunch,raw:{...lunch.raw,tourKeys:["almoco-da-loja"]}})).toBeNull();
  });
});
