import assert from "node:assert/strict";
import {test} from "node:test";
import {createCheckoutReceiptDraftTransport} from "../../supabase/functions/_shared/checkoutReceiptDraft.ts";
const orderId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", key=`onix:${orderId}:customer_paid`;
const now=1_000_000, config={enabled:true,verifiedUntrackedSender:"reservas@onixturismobuzios.com.br"};
const notice={order_id:orderId,event:"customer_paid",dispatch_attempts:1};
const receipt={orderId,currentPaymentState:"paid",boundEmail:"customer@example.test",
  voucherUrl:"https://onixturismobuzios.com.br/v#"+"A".repeat(43),eventCreatedAt:now-100};

test("no I/O when disabled, sender absent, wrong event, or inconsistent idempotency key",async()=>{
  const never=async()=>assert.fail("I/O attempted");
  assert.equal(await createCheckoutReceiptDraftTransport({...config,enabled:false},never,never)(notice,key),"retry");
  assert.equal(await createCheckoutReceiptDraftTransport({...config,verifiedUntrackedSender:""},never,never)(notice,key),"retry");
  assert.equal(await createCheckoutReceiptDraftTransport(config,never,never)({...notice,event:"admin_paid"},key),"retry");
  assert.equal(await createCheckoutReceiptDraftTransport(config,never,never)(notice,"bad"),"retry");
  assert.equal(await createCheckoutReceiptDraftTransport({...config,verifiedUntrackedSender:"demo@resend.dev"},never,never)(notice,key),"retry");
});
test("matching retries use identical payload and stable key, with minimal data",async()=>{
  const requests=[];
  const t=createCheckoutReceiptDraftTransport(config,async()=>receipt,async req=>{
    requests.push(req);if(requests.length===1)throw Error("simulated timeout");return "accepted";
  },()=>now);
  assert.equal(await t(notice,key),"retry");
  assert.equal(await t({...notice,dispatch_attempts:2},key),"accepted");
  assert.deepEqual(requests[0],requests[1]);
  assert.equal(requests[0].endpoint,"https://api.resend.com/emails");
  assert.equal(requests[0].idempotencyKey,key);
  assert.deepEqual(Object.keys(requests[0].body).sort(),["from","subject","text","to"]);
  assert.deepEqual(requests[0].body.to,["customer@example.test"]); // fake recipient only
  assert.ok(requests[0].body.text.includes(receipt.voucherUrl));
});
test("refuses missing/revoked resolution, wrong order, unpaid state, external voucher or old event",async()=>{
  for(const envelope of [
    null,
    {...receipt,currentPaymentState:"payment_review"},
    {...receipt,orderId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"},
    {...receipt,voucherUrl:"https://other.test/v#"+'A'.repeat(43)},
    {...receipt,voucherUrl:receipt.voucherUrl+"?leak=1"},
    {...receipt,boundEmail:"injected@example.test\r\nBCC: other@example.test"},
    {...receipt,eventCreatedAt:now-23*60*60*1000},
  ]){
    let calls=0;
    assert.equal(await createCheckoutReceiptDraftTransport(config,async()=>envelope,async()=>{calls++;return "accepted";},()=>now)(notice,key),"retry");
    assert.equal(calls,0);
  }
});
