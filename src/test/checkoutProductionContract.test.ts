import { describe, expect, it } from "vitest";
import { describeProductionOrder, inspectProductionCreateResponse, productionOrderSupport } from "../../supabase/functions/_shared/checkoutProductionContract";

const input={id:"91111111-1111-4111-8111-111111111111",totalCents:7709,sellerId:"123456",
  payerEmail:"fixture@example.test",returnUrl:"https://onixturismobuzios.com.br/pagamento/retorno"};
const created={id:"ORD"+"1".repeat(26),user_id:123456,external_reference:"onix-"+input.id,
  currency:"BRL",country_code:"BRA",total_amount:"77.09",live_mode:true,status:"processed"};
describe("dormant Mercado Pago production order contract",()=>{
  it("does not authorize either payment method",()=>{
    expect(productionOrderSupport).toEqual({pix:"checkout_api_orders_entitlement_unverified",credit:"signed_in_credit_only_unverified"});
  });
  it("builds the exact automatic Pix payload and stable idempotency key",()=>{
    const args={...input,method:"pix" as const};
    const plan=describeProductionOrder(args);
    expect(describeProductionOrder(args)).toEqual(plan);
    expect(plan.idempotencyKey).toBe(input.id);
    expect(JSON.parse(plan.body)).toEqual({type:"online",processing_mode:"automatic",total_amount:"77.09",
      external_reference:"onix-"+input.id,payer:{email:"fixture@example.test"},
      transactions:{payments:[{amount:"77.09",expiration_time:"PT30M",payment_method:{id:"pix",type:"bank_transfer"}}]}});
    expect(()=>describeProductionOrder({...args,payerEmail:undefined})).toThrow("invalid_payer_email");
  });
  it("builds the manual hosted credit candidate without leaking contact or proof in the return",()=>{
    const args={...input,method:"credit" as const};
    const plan=describeProductionOrder(args);
    const json=JSON.parse(plan.body);
    expect(json).toMatchObject({processing_mode:"manual",total_amount:"77.09",items:[{unit_price:"77.09",quantity:1}],
      config:{online:{success_url:input.returnUrl,failure_url:input.returnUrl,pending_url:input.returnUrl},
        payment_method:{max_installments:1,not_allowed_types:expect.arrayContaining(["wallet","bank_transfer","debit_card"])}}});
    expect(json).not.toHaveProperty("payer");
    for (const returnUrl of [input.returnUrl+"?proof=secret","https://onixturismobuzios.com.br.example.test/pagamento/retorno"]) {
      expect(()=>describeProductionOrder({...args,returnUrl})).toThrow("invalid_order_return");
    }
  });
  it("returns only a verified hosted URL; it does not approve the card payment",()=>{
    const plan=describeProductionOrder({...input,method:"credit"});
    const checkout_url="https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=fixture";
    expect(inspectProductionCreateResponse(plan,201,{...created,checkout_url})).toEqual({
      outcome:"created",gatewayId:created.id,instructions:{creditUrl:checkout_url},
    });
    expect(inspectProductionCreateResponse(plan,201,{...created,checkout_url:"https://wrong.example/checkout/"})).toEqual({
      outcome:"created",gatewayId:created.id,instructions:null,
    });
  });
  it("accepts a matching creation receipt, never treats it as paid",()=>{
    const plan=describeProductionOrder({...input,method:"pix"});
    const receipt={...created,transactions:{payments:[{amount:"77.09",payment_method:{id:"pix",type:"bank_transfer",
      qr_code:"000201"+"1".repeat(30),qr_code_base64:"iVBORw0KGgo"+"A".repeat(20)}}]}};
    expect(inspectProductionCreateResponse(plan,201,receipt)).toEqual({outcome:"created",gatewayId:created.id,
      instructions:{pixCode:receipt.transactions.payments[0].payment_method.qr_code,pixImage:receipt.transactions.payments[0].payment_method.qr_code_base64}});
    for (const body of [null,{...receipt,user_id:9},{...receipt,live_mode:false},{...receipt,country_code:"ARG"},
      {...receipt,total_amount:"77.10"},{...receipt,external_reference:"other"},{...receipt,transactions:{payments:[]}}]) {
      expect(inspectProductionCreateResponse(plan,201,body)).toEqual({outcome:"unknown"});
    }
    for (const status of [400,409,422,429,500,503]) {
      expect(inspectProductionCreateResponse(plan,status,receipt)).toEqual({outcome:"unknown"});
    }
  });
});
