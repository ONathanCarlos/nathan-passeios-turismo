// Internal, sandbox-only dispatcher, never enabled on the live project by
// this draft. There is deliberately no email dispatch here.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.105.4";
import { normalizeSubscription } from "../_shared/adminPushAuth.ts";
import { pilotKey } from "../_shared/adminPushKey.ts";
import { checkoutAndroidNotice, drainCheckoutNotices, type CheckoutNotice } from "../_shared/checkoutNoticeQueue.ts";

const env=(name:string)=>Deno.env.get(name)??"";
const result=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,
  headers:{"Cache-Control":"private, no-store","Content-Type":"application/json"}});
const backend=env("SUPABASE_URL");
const shared=env("ONIX_CHECKOUT_STAGING_SWEEP_SECRET");
const service=env("SUPABASE_SERVICE_ROLE_KEY");

function sandboxEnabled() {
  try {
    const db=new URL(backend);
    return env("ONIX_CHECKOUT_ENABLE")==="sandbox-only"
      && env("ONIX_CHECKOUT_STAGING_ANDROID")==="isolated-enrollment"
      && db.origin===env("ONIX_CHECKOUT_STAGING_DB")
      && !db.hostname.includes("tznharvftwgjpkqmxleb") && shared.length>=32 && service.length>=32;
  } catch { return false; }
}

Deno.serve(async req=>{
  if(!sandboxEnabled())return result({ok:false},404);
  if(req.method!=="POST" || req.headers.has("origin") || req.headers.get("authorization")!=="Bearer "+shared) {
    return result({ok:false},401);
  }
  const db=createClient(backend,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const vapid=JSON.parse(pilotKey(service,"android-live")||"null");
  if(!vapid)return result({ok:false},503);
  try {
    const totals=await drainCheckoutNotices({
      claim:async (lease,limit)=>{
        const {data,error}=await db.rpc("onix_checkout_claim_notices",{p_lease:lease,p_limit:limit,
          p_events:["admin_paid","admin_payment_review"]});
        if(error)throw Error("cannot_claim_notices");
        return data as CheckoutNotice[];
      },
      finish:async (notice,lease,accepted)=>{
        const {data,error}=await db.rpc("onix_checkout_finish_notice",{p_order:notice.order_id,p_event:notice.event,
          p_lease:lease,p_delivered:accepted});
        if(error)throw Error("cannot_finish_notice");
        return data===true;
      },
    },async notice=>{
      const payload=checkoutAndroidNotice(notice);
      if(!payload)return "retry";
      const {data:order,error:lookupError}=await db.from("onix_checkout_orders").select("state")
        .eq("id",notice.order_id).maybeSingle();
      if(lookupError || order?.state!==(notice.event==="admin_paid"?"paid":"payment_review"))return "retry";
      const {data:phone,error:phoneError}=await db.from("onix_android_booking_push")
        .select("endpoint,p256dh,auth").eq("slot",1).maybeSingle();
      const subscription=normalizeSubscription(phone?{endpoint:phone.endpoint,keys:{p256dh:phone.p256dh,auth:phone.auth}}:null);
      if(phoneError || !subscription)return "retry";
      // Only isolated deployments with an explicitly enrolled test device
      // can use this path. No customer name, phone, amount or tour in payload.
      await webpush.sendNotification(subscription,JSON.stringify(payload),{
        vapidDetails:vapid,TTL:600,urgency:"high",timeout:6500,
      });
      return "accepted";
    },5);
    return result({ok:totals.retry===0,...totals},totals.retry>0?503:200);
  } catch { return result({ok:false},503); }
});
