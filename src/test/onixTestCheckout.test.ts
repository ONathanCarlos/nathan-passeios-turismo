import { expect, it, describe } from "vitest";
import { officialCheckout, parseCents, quote, reference, verifyOrder } from "../../supabase/functions/_shared/onixTestCheckout";
import type { Order, OrderExpectation } from "../../supabase/functions/_shared/onixTestCheckout";

const id="ac5b3b8a-7d1e-4f25-8a58-7f41cb808c4b", orderId="ORDTST"+"A".repeat(26), seller="12345";
const expected:OrderExpectation={id,orderId,seller,method:"pix",amount:7500};
const approved:Order={id:orderId,user_id:seller,external_reference:reference(id),currency:"BRL",
 total_amount:"75.00",total_paid_amount:"75.00",status:"processed",live_mode:false,
 transactions:{payments:[{status:"processed",status_detail:"accredited",paid_amount:"75.00",payment_method:{id:"pix",type:"bank_transfer"}}]}};
describe("checkout da escuna em ambiente isolado",()=>{
 it("does not trust unsafe currency or floating-point pricing",()=>{
   expect(parseCents("70.01")).toBe(7001);
   expect(parseCents("70.001")).toBe(null);
   expect(quote(7000,2,[4,5,6,10],"pix",true)).toBe(23500);
   expect(quote(7000,1,[],"credit",true)).toBe(8200);
   expect(quote(7000,1,[],"pix",false)).toBe(7000);
 });
 it("only treats a fresh matching order and matching accredited payment as paid",()=>{
   expect(verifyOrder(approved,expected).result).toBe("paid");
   expect(verifyOrder({...approved,status:"created",transactions:undefined},expected).result).toBe("pending");
   expect(verifyOrder({...approved,status:"created"},expected).result).toBe("review");
 });
 it("does not confirm a different method, amount, merchant, currency, or reference",()=>{
   expect(verifyOrder(approved,{...expected,method:"credit"}).result).toBe("review");
   expect(verifyOrder({...approved,total_paid_amount:"74.99"},expected).result).toBe("review");
   expect(()=>verifyOrder({...approved,user_id:"other"},expected)).toThrow();
   expect(()=>verifyOrder({...approved,currency:"USD"},expected)).toThrow();
   expect(()=>verifyOrder({...approved,external_reference:"other"},expected)).toThrow();
   expect(()=>verifyOrder({...approved,live_mode:true},expected)).toThrow();
 });
 it("keeps ambiguous failures from freeing a place and identifies terminal/canceled orders",()=>{
   const unpaid={...approved,transactions:undefined};
   expect(verifyOrder({...unpaid,status:"failed"},expected).result).toBe("pending");
   expect(verifyOrder({...unpaid,status:"expired"},expected).result).toBe("closed");
   expect(verifyOrder({...unpaid,status:"refunded"},expected).result).toBe("review");
 });
 it("only allows the official hosted checkout links",()=>{
   expect(officialCheckout("https://www.mercadopago.com.br/checkout/v1/redirect")).not.toBe(null);
   expect(officialCheckout("https://mercadopago.com.br.evil.tld/checkout/a")).toBe(null);
   expect(officialCheckout("https://evil@www.mercadopago.com.br/checkout/a")).toBe(null);
 });
});
