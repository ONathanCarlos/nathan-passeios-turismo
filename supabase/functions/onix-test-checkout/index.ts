import { createClient } from "npm:@supabase/supabase-js@2.105.4";
import { validAdminToken } from "../_shared/adminPushAuth.ts";
import { isTravelDate } from "../_shared/tourAvailability.ts";
import { LIVE_PROJECT, TERM, isMethod, mpOrderId, paidMessage, proof, reference, uuid, validEmail, verifyOrder } from "../_shared/onixTestCheckout.ts";
import type { Method, Order, PaymentUI } from "../_shared/onixTestCheckout.ts";

const get = (s:string) => Deno.env.get(s) ?? "";
const url = get("SUPABASE_URL");
const service = get("SUPABASE_SERVICE_ROLE_KEY");
const mode = get("ONIX_TEST_CHECKOUT_MODE");
const origin = get("ONIX_TEST_CHECKOUT_ORIGIN");
const backendAllowed = () => {
  try {
    const backend = new URL(url), frontend = new URL(origin);
    return get("ONIX_TEST_CHECKOUT_ENABLE") === "isolated" && ["mock","sandbox"].includes(mode)
      && backend.origin === get("ONIX_TEST_CHECKOUT_DB_ORIGIN") && !backend.hostname.includes(LIVE_PROJECT)
      && !/^(www\.)?(onixturismobuzios|nathanturismo|natanturismo)\.com\.br$/i.test(frontend.hostname)
      && frontend.origin === origin
      && (frontend.protocol === "https:" || (mode === "mock" && ["127.0.0.1","localhost"].includes(frontend.hostname)));
  } catch { return false; }
};
const headers = () => ({"Content-Type":"application/json","Cache-Control":"no-store, private","Referrer-Policy":"no-referrer",
  "Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin"});
const json = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:headers()});
const enc=new TextEncoder();
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const hash=async(value:string)=>hex(await crypto.subtle.digest("SHA-256",enc.encode("onix-checkout-staging:"+value)));
class CheckoutError extends Error { constructor(message:string,readonly status=409){super(message);} }
const fail=(message:string,status?:number):never=>{throw new CheckoutError(message,status);};
const text=(x:unknown,len:number)=>typeof x==="string"&&x.trim().length<=len?x.trim():"";

type Row = {id:string; proof_hash:string; day:string; customer_name:string; email:string; phone:string; adults:number;
  child_ages:number[]; seats:number; method:Method; amount_cents:number; state:string; gateway_order:string|null;
  payment_ui:PaymentUI|null; expires_at:string|null; created_at:string};
type Db = ReturnType<typeof createClient>;
const readRow=async(db:Db,id:string):Promise<Row|null>=>{
 const {data,error}=await db.from("onix_test_checkouts").select("*").eq("id",id).maybeSingle();
 if(error) fail("storage_unavailable",503); return data as Row|null;
};
const toCustomer=(r:Row)=>({id:r.id, day:r.day, seats:r.seats, method:r.method, state:r.state, amount:r.amount_cents, expires:r.expires_at,
  payment:r.state==="pending"&&!!r.expires_at&&Date.parse(r.expires_at)>Date.now()?{pixCode:r.payment_ui?.pixCode,pixImage:r.payment_ui?.pixImage,cardUrl:r.payment_ui?.cardUrl}:null,
  voucher:r.state==="paid"?{code:"TESTE-"+r.id.slice(0,8).toUpperCase(),name:r.customer_name,day:r.day,seats:r.seats,amount:r.amount_cents,message:paidMessage(r.id,r.day)}:null});
const storage=async<T>(p:PromiseLike<{data:unknown;error:{message:string}|null}>):Promise<T>=>{
 const {data,error}=await p;
 if(error) { if (["no_seats","already_released","quote_changed_rebook","past_tour","invalid_day","invalid_input","checkout_not_found"].includes(error.message)) fail(error.message);
  fail("storage_unavailable",503); } return data as T;
};
const api=async<T>(endpoint:string,payload?:unknown,idempotency?:string):Promise<T>=>{
 const token=get("MP_TEST_ACCESS_TOKEN"); if(!token) fail("sandbox_not_configured",503);
 const res=await fetch(endpoint,{method:payload?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(12000),
  headers:{Authorization:"Bearer "+token,Accept:"application/json",...(payload?{"Content-Type":"application/json","X-Idempotency-Key":idempotency!}:{})},
  body:payload?JSON.stringify(payload):undefined});
 if(!res.ok) fail("sandbox_provider_unavailable",502); return await res.json() as T;
};
const seller=async()=>{
 const p=await api<{id?:string|number;tags?:string[];site_id?:string}>("https://api.mercadolibre.com/users/me");
 if(!p.tags?.includes("test_user")||p.site_id!=="MLB"||!/^\d+$/.test(String(p.id))) fail("sandbox_account_unverified",503);
 return String(p.id);
};
const orderUrl="https://api.mercadopago.com/v1/orders";
const persist=async(db:Db,r:Row,id:string,result:string,ui:PaymentUI|null=null)=>storage<Row>(db.rpc("onix_test_payment_result",{
 p_id:r.id,p_order:id,p_result:result,p_ui:ui}));
const reconcile=async(db:Db,r:Row,id:string,owner?:string)=>{
 if(!mpOrderId(id)) fail("invalid_order");
 const o=await api<Order>(orderUrl+"/"+id);
 let check;
 try { check=verifyOrder(o,{id:r.id,orderId:id,amount:r.amount_cents,method:r.method,seller:owner??await seller(),sandboxEvidence:r.payment_ui?.sandboxEvidence}); }
 catch(e){ if(e instanceof CheckoutError) throw e; fail("provider_order_unverified",409); }
 const next=check!.ui, prior=r.payment_ui;
 return persist(db,r,id,check!.result,{
   ...next,cardUrl:next.cardUrl??prior?.cardUrl??null,
   pixCode:next.pixCode??prior?.pixCode??null,pixImage:next.pixImage??prior?.pixImage??null,
 });
};
const allowedMethod=(method:Method)=>{
 if(mode==="sandbox"&&method==="credit"&&get("ONIX_TEST_CREDIT_VERIFIED")!=="yes")fail("credit_sandbox_disabled");
 if(mode==="sandbox"&&!get("MP_TEST_ACCESS_TOKEN"))fail("sandbox_not_configured",503);
};
const release=async(db:Db,r:Row,ownerChecked?:string)=>{
 allowedMethod(r.method);
 const held=await storage<Row>(db.rpc("onix_test_release",{p_id:r.id}));
 if(!held.expires_at || Date.now()>=Date.parse(held.expires_at)) fail("release_requires_review");
 if(mode==="mock") return persist(db,held,"MOCK-"+held.id,"pending",{cardUrl:null,pixCode:null,pixImage:null,sandboxEvidence:true});
 const owner=ownerChecked??await seller();
 const amount=(held.amount_cents/100).toFixed(2);
 const payer={email:"test_payer@example.com"};
 const common={type:"online",total_amount:amount,external_reference:reference(held.id),payer};
 const returned=origin+"/passeios/escuna/pagamento-teste";
 const payload=held.method==="pix"?{...common,processing_mode:"automatic",payer:{...payer,first_name:"APRO"},
   transactions:{payments:[{amount,expiration_time:"PT30M",payment_method:{id:"pix",type:"bank_transfer"}}]}}
   :{...common,processing_mode:"manual",expiration_time:"PT30M",items:[{title:"Escuna • TESTE sem reserva real",unit_price:amount,quantity:1}],
      config:{online:{success_url:returned,failure_url:returned,pending_url:returned,auto_return:"all"},
        payment_method:{max_installments:1,not_allowed_types:["account_money","debit_card","prepaid_card","ticket","bank_transfer"]}}};
 const o=await api<Order>(orderUrl,payload,held.id);
 if(!mpOrderId(o.id)) fail("provider_order_unverified");
 let issued;
 try {issued=verifyOrder(o,{id:held.id,orderId:o.id,amount:held.amount_cents,method:held.method,seller:owner});}
 catch {fail("provider_order_unverified");}
 const attached=await persist(db,held,o.id,"pending",issued!.ui);
 // Always read the order independently before treating a payment as final.
 return await reconcile(db,attached,o.id,owner);
};
async function signedHook(req:Request,id:string) {
 const secret=get("MP_TEST_WEBHOOK_SECRET"); if(!secret)return false;
 const rid=req.headers.get("x-request-id")??"";
 const sig=req.headers.get("x-signature")??"";
 const m=/^ts=(\d{10}|\d{13}),\s*v1=([a-fA-F0-9]{64})$/.exec(sig);
 if(!m||!/^[-\w]{1,160}$/.test(rid))return false;
 const ts=Number(m[1])*(m[1].length===10?1000:1);
 if(Math.abs(Date.now()-ts)>5*60_000)return false;
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const raw=Uint8Array.from(m[2].match(/../g)!,s=>parseInt(s,16));
 return crypto.subtle.verify("HMAC",key,raw,enc.encode("id:"+id.toLowerCase()+";request-id:"+rid+";ts:"+m[1]+";"));
}
Deno.serve(async(req)=>{
 if(!backendAllowed())return new Response("Not available",{status:404});
 const incoming=new URL(req.url),hook=incoming.searchParams.has("data.id");
 if(!hook && req.headers.get("origin")!==origin)return json({ok:false,error:"origin_blocked"},403);
 if(req.method==="OPTIONS"&&!hook)return new Response(null,{status:204,headers:headers()});
 if(req.method!=="POST")return json({ok:false,error:"method"},405);
 try {
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  if(hook){
    const id=incoming.searchParams.get("data.id");
    if(mode!=="sandbox" || incoming.searchParams.get("type")!=="order" || !mpOrderId(id) || !(await signedHook(req,id))) return json({ok:false,error:"invalid_signature"},401);
    const row=await storage<Row|null>(db.from("onix_test_checkouts").select("*").eq("gateway_order",id).maybeSingle());
    if(!row) return json({ok:false,error:"unknown_or_not_attached"},503);
    await reconcile(db,row,id);
    return json({ok:true});
  }
  const raw=await req.text(); if(raw.length>12000)return json({ok:false,error:"invalid_input"},400);
  const input=JSON.parse(raw || "{}");
  const action=input?.action;
  if (typeof action!=="string")fail("invalid_input",400);
  const admin=action.startsWith("admin_");
  if(admin && !(await validAdminToken(input.token,service))) fail("unauthorized",401);
  if(["available","admin_set_day","admin_stock","request"].includes(action)) {
    if(!isTravelDate(input.day))fail("invalid_day",400);
    const eligible=await storage<boolean>(db.rpc("onix_test_eligible_day",{p_day:input.day}));
    if(!eligible)fail("invalid_day",400);
  }
  if(action==="admin_set_day"){
    if(!Number.isInteger(input.seats)||input.seats<0||input.seats>50||
      (input.base!=null&&(!Number.isInteger(input.base)||input.base<100||input.base>100000))||
      (input.central!=null&&typeof input.central!=="boolean"))fail("invalid_input",400);
    await storage(db.rpc("onix_test_set_day",{p_day:input.day,p_seats:input.seats,p_base:input.base??null,p_central:input.central??null}));
    return json({ok:true});
  }
  if(action==="available"||action==="admin_stock") {
    const day=await storage<{base_cents:number;central_pier:boolean}|null>(db.from("onix_test_checkout_days").select("base_cents,central_pier").eq("day",input.day).maybeSingle());
    const available=await storage<number|null>(db.rpc("onix_test_slots",{p_day:input.day}));
    if(action==="admin_stock"){
      const bookings=await storage<{seats:number;state:string}[]>(db.from("onix_test_checkouts").select("seats,state")
        .eq("day",input.day).in("state",["releasing","pending","paid","payment_review"]));
      const confirmed=bookings.filter(b=>b.state==="paid").reduce((acc,b)=>acc+b.seats,0);
      const held=bookings.filter(b=>b.state!=="paid").reduce((acc,b)=>acc+b.seats,0);
      return json({ok:true,available:available??0,held,confirmed,base:day?.base_cents??7000,central:day?.central_pier??false});
    }
    return json({ok:true,available:available??0,open:true,base:day?.base_cents??7000,central:day?.central_pier??false,mode});
  }
  if(action==="admin_list") {
    const rows=await storage<Row[]>(db.from("onix_test_checkouts").select("id,day,customer_name,email,phone,seats,method,amount_cents,state,created_at").order("created_at",{ascending:false}).limit(100));
    const jobs=await storage<{checkout_id:string;channel:string;outcome:string}[]>(db.from("onix_test_paid_delivery").select("checkout_id,channel,outcome").in("checkout_id",rows.map(x=>x.id).concat("00000000-0000-4000-8000-000000000000")));
    return json({ok:true,rows,jobs,mode});
  }
  if(!uuid(input.id))fail("invalid_input",400);
  if(!admin && !proof(input.proof))fail("invalid_input",400);
  let r=await readRow(db,input.id);
  const ph=admin?"":await hash(input.proof);
  if(r && !admin && r.proof_hash!==ph)fail("not_found",404);
  let ownerChecked:string|undefined;
  if(action==="request"&&(!r||r.state==="review")) {
    const name=text(input.name,100),email=text(input.email,200).toLowerCase(),phone=text(input.phone,40).replace(/\D/g,"");
    const a=input.adults,ages=input.ages,m=input.method,expected=input.expected;
    if(name.length<2||!validEmail(email)||!/^\d{8,15}$/.test(phone)||!Number.isInteger(a)||a<1||
     !Array.isArray(ages)||ages.some(x=>!Number.isInteger(x)||x<0||x>10)||a+ages.length>50||
     !isMethod(m)||!Number.isInteger(expected)||expected<1||input.accepted!==true)fail("invalid_input",400);
    allowedMethod(m);
    if(mode==="sandbox")ownerChecked=await seller(); // known bad configuration never consumes seats
    r=await storage<Row>(db.rpc("onix_test_start",{p_id:input.id,p_proof:ph,p_day:input.day,p_name:name,p_email:email,
      p_phone:phone,p_adults:a,p_ages:ages,p_method:m,p_expected:expected,p_terms:TERM}));
    if(!r || r.proof_hash!==ph)fail("not_found",404);
  }
  if(!r)fail("not_found",404);
  if(action==="admin_release") r=await release(db,r!);
  else if((action==="request"||action==="refresh")&&r!.state==="releasing"){
    const now=new Date();
    if(r!.expires_at && Date.parse(r!.expires_at)>now.getTime()){
      const claim=await storage<{id:string}|null>(db.from("onix_test_checkouts")
        .update({next_customer_reconcile_at:new Date(now.getTime()+30_000).toISOString()})
        .eq("id",r!.id).eq("state","releasing").lte("next_customer_reconcile_at",now.toISOString())
        .select("id").maybeSingle());
      if(claim)try{ r=await release(db,r!,ownerChecked); }catch{
        // The provider may have received the request. Preserve this hold and
        // retry the same idempotency key; never create a second booking/order.
        r=await readRow(db,input.id)??r;
      }
    }
  }
  else if(action==="admin_mock_paid"){
    if(mode!=="mock"||r!.state!=="pending"||r!.gateway_order!=="MOCK-"+r!.id)fail("simulation_not_allowed");
    r=await persist(db,r!,r!.gateway_order!,"paid");
  } else if(action==="refresh"&&mode==="sandbox"&&r!.state==="pending"&&r!.gateway_order){
    // Atomic per-order cooldown across tabs/device sessions; only the server calls MP.
    const now=new Date();
    const claim=await storage<{id:string}|null>(db.from("onix_test_checkouts")
      .update({next_customer_reconcile_at:new Date(now.getTime()+30_000).toISOString()})
      .eq("id",r!.id).eq("state","pending").lte("next_customer_reconcile_at",now.toISOString())
      .select("id").maybeSingle());
    if(claim) r=await reconcile(db,r!,r!.gateway_order!);
  } else if(!["request","status","refresh"].includes(action))fail("unknown_action",400);
  return json({ok:true,checkout:toCustomer(r!)});
 }catch(e){
  if(e instanceof CheckoutError)return json({ok:false,error:e.message},e.status);
  if(e instanceof SyntaxError)return json({ok:false,error:"invalid_input"},400);
  return json({ok:false,error:"temporarily_unavailable"},503);
 }
});
