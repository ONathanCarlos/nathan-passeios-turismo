import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { productionReadGateway, sandboxGateway, officialCreditLink, checkoutInstructions } from "../../supabase/functions/_shared/checkoutGateway";

const id = "91111111-1111-4111-8111-111111111111";
const cardId = "ORDTST" + "1".repeat(26);
const pixId = "ORD" + "2".repeat(26);
const seller = { id:123456, site_id:"MLB", tags:["test_user"] };
const cardOrder = { id:cardId, user_id:123456, external_reference:"onix-"+id, country_code:"BRA", total_amount:"77.00",
  checkout_url:"https://www.mercadopago.com.br/checkout/test", status:"created" };
const testPix = { qr_code:"000201"+("1".repeat(32)), qr_code_base64:"iVBORw0KGgo"+"A".repeat(20),
  ticket_url:"https://www.mercadopago.com.br/sandbox/payments/example" };
const quote = { orderKey:id, lineTitle:"Escuna", cents:7700, returnUrl:"https://staging.example.test/pagamento/retorno-teste" };
const gate = {create:"private-test-only",sellerId:"123456",returnOrigin:"https://staging.example.test"};
const fake = (obj:unknown) => new Response(JSON.stringify(obj),{headers:{"content-type":"application/json"}});

describe("isolated Mercado Pago SDK adapter",()=>{
  beforeAll(()=>vi.stubGlobal("AbortSignal", {timeout:()=>new AbortController().signal}));
  afterAll(()=>vi.unstubAllGlobals());
  it("denies non-test credentials before an order call", async ()=>{
    const transport=vi.fn(async()=>fake({...seller,tags:[]}));
    await expect(sandboxGateway("dummy", transport)).rejects.toThrow("sandbox_seller_not_verified");
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("denies POST by default or when the pinned seller differs", async () => {
    const transport=vi.fn(async()=>fake(seller));
    for (const conf of [undefined, {...gate,sellerId:"999999"}]) {
      const mp=await sandboxGateway("dummy",transport,conf);
      await expect(mp.start({...quote,method:"pix"})).rejects.toThrow("sandbox_order_creation_disabled");
    }
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it.each(["pix","credit"] as const)("replays identical cents and request key after ambiguous %s network failure",async method=>{
    const requests: RequestInit[] = [];
    const result = {...cardOrder,total_amount:"77.09", ...(method==="pix" ?
      {id:pixId,transactions:{payments:[{payment_method:testPix}]}} : {})};
    const transport=vi.fn(async (url: string, init?:RequestInit) => {
      if (url.endsWith("/users/me")) return fake(seller);
      requests.push(init!);
      if (requests.length===1) throw new Error("network lost");
      return fake(result);
    });
    const mp=await sandboxGateway("dummy",transport as typeof fetch,gate);
    const input={...quote,cents:7709,method};
    await expect(mp.start(input)).rejects.toThrow("network lost");
    await expect(mp.start(input)).resolves.toMatchObject({orderId:result.id});
    expect(requests).toHaveLength(2);
    expect(requests[0].headers).toEqual(requests[1].headers);
    expect(requests[1].headers).toMatchObject({"X-Idempotency-Key":id});
    expect(requests[0].body).toEqual(requests[1].body);
    const body=JSON.parse(String(requests[1].body));
    expect(body).toMatchObject({total_amount:"77.09",external_reference:"onix-"+id,payer:{email:"test_payer@example.com"}});
    if (method==="pix") expect(body.transactions.payments[0]).toMatchObject({amount:"77.09",expiration_time:"PT30M",payment_method:{id:"pix",type:"bank_transfer"}});
    else expect(body.items[0]).toMatchObject({unit_price:"77.09",quantity:1});
    await expect(mp.start({...input,returnUrl:"https://other-staging.example.test/pagamento/retorno-teste"})).rejects.toThrow("unsafe_sandbox_return");
    expect(requests).toHaveLength(2);
  });
  it("keeps a stable idempotency key and restricts the hosted card checkout",async()=>{
    const transport=vi.fn(async (url: string, init?:RequestInit)=> url.endsWith("/users/me") ? fake(seller) : fake(cardOrder));
    const mp=await sandboxGateway("dummy", transport as typeof fetch, gate);
    const started=await mp.start({...quote,method:"credit"});
    expect(started).toEqual({orderId:cardId,instructions:{creditUrl:cardOrder.checkout_url}});
    const req=transport.mock.calls[1][1]!;
    expect(req.headers).toMatchObject({"X-Idempotency-Key":id});
    expect(JSON.parse(String(req.body)).config.payment_method.not_allowed_types).toContain("debit_card");
    expect(JSON.parse(String(req.body)).config.payment_method.not_allowed_types).toContain("bank_transfer");
    await expect(mp.start({...quote,method:"credit",returnUrl:"https://onixturismobuzios.com.br/pagamento"})).rejects.toThrow("unsafe_sandbox_return");
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("accepts only sanitized Pix instructions from a verified sandbox order",async()=>{
    const pixOrder = {...cardOrder,id:pixId,transactions:{payments:[{payment_method:testPix}]}};
    const transport=vi.fn(async (url: string)=> url.endsWith("/users/me") ? fake(seller) : fake(pixOrder));
    const mp=await sandboxGateway("dummy",transport as typeof fetch,gate);
    await expect(mp.start({...quote,method:"pix"})).resolves.toEqual({orderId:pixId,
      instructions:{pixCode:testPix.qr_code,pixImage:testPix.qr_code_base64}});
    expect(checkoutInstructions({...pixOrder,transactions:{payments:[{payment_method:{...testPix,qr_code_base64:"<svg/>"}}]}}, "pix")).toBeNull();
    expect(officialCreditLink("https://www.mercadopago.com.br.example.com/checkout/order")).toBeNull();
    expect(officialCreditLink("https://www.mercadopago.com.br@evil.example/checkout/order")).toBeNull();
  });
  it("reads an order from the pinned API before returning paid", async ()=>{
    const paid={...cardOrder,status:"processed",transactions:{payments:[{status:"processed",status_detail:"accredited",amount:"77.00",payment_method:{type:"credit_card"}}]}};
    const transport=vi.fn(async (url: string)=> url.endsWith("/users/me")?fake(seller):fake(paid));
    const mp=await sandboxGateway("dummy",transport as typeof fetch,gate);
    await expect(mp.read({gatewayId:cardId,externalReference:"onix-"+id,totalCents:7700,method:"credit"}))
      .resolves.toEqual({result:"paid",instructions:null});
    expect(transport.mock.calls[1][0]).toBe("https://api.mercadopago.com/v1/orders/"+cardId);
  });
});

describe("production Mercado Pago read-only connection", () => {
  beforeAll(() => vi.stubGlobal("AbortSignal", {timeout:()=>new AbortController().signal}));
  afterAll(() => vi.unstubAllGlobals());
  const productionOrder = "ORD" + "9".repeat(26);
  const expected = {gatewayId:productionOrder,externalReference:"onix-"+id,totalCents:7700,method:"credit" as const};
  const paid = {...cardOrder,id:productionOrder,live_mode:true,status:"processed",
    transactions:{payments:[{status:"processed",status_detail:"accredited",amount:"77.00",payment_method:{type:"credit_card"}}]}};
  it("never offers order creation and reads only an order from the expected seller", async ()=>{
    const transport=vi.fn(async (url:string, init?:RequestInit) => {
      expect(init?.method).toBe("GET");
      expect(init?.body).toBeUndefined();
      return url.endsWith("/users/me") ? fake({...seller,tags:["normal"]}) : fake(paid);
    });
    const mp=await productionReadGateway("APP_USR-fixture-only","123456",transport as typeof fetch);
    expect(mp.sellerPinned).toBe(true);
    expect(mp).not.toHaveProperty("start");
    await expect(mp.read(expected)).resolves.toEqual({result:"paid"});
    await expect(mp.read({...expected,gatewayId:cardId})).rejects.toThrow("production_order_verification_unavailable");
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("rejects test and mismatched seller credentials and never reads an unpinned order",async()=>{
    const transport=vi.fn(async()=>fake({...seller,tags:["normal"]}));
    await expect(productionReadGateway("TEST-fixture","123456",transport)).rejects.toThrow();
    expect(transport).not.toHaveBeenCalled();
    await expect(productionReadGateway("APP_USR-fixture","999999",transport)).rejects.toThrow();
    const unpinned=await productionReadGateway("APP_USR-fixture","",transport);
    expect(unpinned.sellerPinned).toBe(false);
    await expect(unpinned.read(expected)).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(2);
  });
});
