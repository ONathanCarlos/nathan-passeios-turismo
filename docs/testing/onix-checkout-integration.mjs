// Local synthetic test of actual checkout/voucher Edge code and real PostgreSQL state.
// Run with Node 22+ and an independently installed fixture-only dependency directory:
//   npm install --prefix /tmp/onix-e2e-deps @electric-sql/pglite@0.3.15 esbuild@0.25.12 @supabase/supabase-js@2.105.4
//   ONIX_E2E_DEPS=/tmp/onix-e2e-deps node docs/testing/onix-checkout-integration.mjs
// Network is intercepted; no project, credential, order or person is real.
import assert from "node:assert/strict";
import { createHmac, createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { runInNewContext } from "node:vm";

const deps = process.env.ONIX_E2E_DEPS;
assert.ok(deps, "Set ONIX_E2E_DEPS to the isolated fixture dependencies");
const require = createRequire(path.join(deps, "package.json"));
const { build } = require("esbuild");
const { PGlite } = await import(pathToFileURL(require.resolve("@electric-sql/pglite")));
const db = new PGlite();
const sha = s => createHash("sha256").update(s).digest("hex");
const runtime = {
  SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "fixture-only-service-012345678901234567890",
  ONIX_CHECKOUT_ENABLE:"sandbox-only", ONIX_CHECKOUT_STAGING_ORIGIN:"https://local-front.example.test",
  ONIX_CHECKOUT_STAGING_DB:"https://abcdefghijklmnopqrst.supabase.co", ONIX_CHECKOUT_VOUCHER_STATUS:"1",
  ONIX_CHECKOUT_STAGING_CREATE:"private-test-only", ONIX_CHECKOUT_STAGING_SELLER_ID:"987654",
  MP_TEST_ACCESS_TOKEN:"fixture-only-gateway", MP_TEST_WEBHOOK_SECRET:"fixture-only-webhook",
  ONIX_CHECKOUT_STAGING_SWEEP_SECRET:"fixture-only-worker-012345678901234567890",
  ONIX_CHECKOUT_STAGING_ANDROID:"isolated-enrollment",
  ONIX_CHECKOUT_STAGING_ANDROID_ENDPOINT_SHA256:sha("https://fcm.googleapis.com/fcm/send/FIXTURE_ONLY"),
};
let edge;
globalThis.Deno = {env:{ get:k=>runtime[k] },serve:f=>{edge=f;}};
const mk = n=>`32111111-1111-4111-8111-11111111${String(n).padStart(4,"0")}`;
const date="2099-11-30", slotTime=date+"T17:00:00Z";
const fixtures = [1,2,3].map(n=>({id:mk(n),req:mk(n+100),v:mk(n+200),proof:String(n).repeat(64),token:String(n+3).repeat(64),
  provider:"ORDTST"+String(n).repeat(26),providerState:"created"}));
const tables=new Set(["reservas","reserva_passeios","reserva_voucher_emissoes","reserva_voucher_acessos","onix_checkout_orders","onix_checkout_slots","onix_checkout_seat_holds","onix_checkout_review_selections","tours","booking_terms_acceptances","onix_android_booking_push"]);
const ok = (data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
const idFields=/^[a-z_]+$/;
let getCount=0, postCount=0;
const fixtureFetch=async (resource,init={})=>{
  const url=new URL(resource instanceof Request?resource.url:resource);
  if(url.hostname==="api.mercadolibre.com"){
    assert.equal(url.pathname,"/users/me");
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer "+runtime.MP_TEST_ACCESS_TOKEN);
    return ok({id:987654,site_id:"MLB",tags:["test_user"]});
  }
  if(url.hostname==="api.mercadopago.com"){
    const create=init.method==="POST";
    const payload=create?JSON.parse(init.body):null;
    const f=create?fixtures.find(f=>"onix-"+f.req===payload.external_reference):fixtures.find(f=>url.pathname.endsWith("/"+f.provider));
    assert.ok(f); assert.equal(new Headers(init.headers).get("authorization"),"Bearer "+runtime.MP_TEST_ACCESS_TOKEN);
    if(create) {
      ++postCount;
      assert.equal(new Headers(init.headers).get("x-idempotency-key"),f.req);
      assert.equal(payload.total_amount,"77.00");
    } else ++getCount;
    const status=f.providerState;
    return ok({id:f.provider,user_id:987654,currency:"BRL",country_code:"BRA",external_reference:"onix-"+f.req,
      status,total_amount:"77.00",...(status==="processed"?{total_paid_amount:f.wrongAmount?"70.00":"77.00"}:{}),
      checkout_url:"https://www.mercadopago.com.br/checkout/test-fake-only",transactions:{payments:[
        {status,status_detail:status==="processed"?"accredited":"pending",amount:"77.00",payment_method:{type:"credit_card",id:"visa"}},
      ]}});
  }
  assert.equal(url.origin,runtime.SUPABASE_URL);
  const endpoint=url.pathname.replace(/^\/rest\/v1\//,"");
  const method=init.method??"GET";
  if(endpoint.startsWith("rpc/")){
    const x=JSON.parse(init.body);
    try {
      let list;
      if(endpoint==="rpc/onix_checkout_hold") list=(await db.query(
        "select to_jsonb(r) data from public.onix_checkout_hold($1,$2,$3,$4,$5,$6,$7::uuid[],$8) r",
        [x.p_id,x.p_reservation_id,x.p_proof_hash,x.p_total_cents,x.p_people,x.p_method,x.p_slots,x.p_receipt_email])).rows;
      else if(endpoint==="rpc/onix_checkout_claim_sweep") {
        const claimed=await db.query("select to_jsonb(r) data from public.onix_checkout_claim_sweep($1) r",[x.p_limit]);
        return ok(claimed.rows.map(r=>r.data));
      }
      else if(endpoint==="rpc/onix_checkout_record_result") list=(await db.query(
        "select to_jsonb(r) data from public.onix_checkout_record_result($1,$2,$3) r",
        [x.p_id,x.p_provider_order,x.p_result])).rows;
      else if(endpoint==="rpc/onix_checkout_claim_notices") return ok((await db.query(
        "select * from public.onix_checkout_claim_notices($1,$2,$3)",[x.p_lease,x.p_limit,x.p_events])).rows);
      else if(endpoint==="rpc/onix_checkout_finish_notice") return ok((await db.query(
        "select public.onix_checkout_finish_notice($1,$2,$3,$4) result",[x.p_order,x.p_event,x.p_lease,x.p_delivered])).rows[0].result);
      else assert.fail("Unexpected RPC "+endpoint);
      return ok(list[0].data);
    } catch(e) { return ok({message:e.message},400); }
  }
  assert.ok(tables.has(endpoint),endpoint);
  const bindings=[],filters=[];
  for(const [col,v] of url.searchParams){
    if(["limit","order","select"].includes(col))continue;
    assert.match(col,idFields);
    if(v.startsWith("eq.")){ bindings.push(v.slice(3));filters.push(col+" = $"+bindings.length); }
    else if(v==="is.null")filters.push(col+" is null");
    else if(v==="not.is.null")filters.push(col+" is not null");
    else if(v.startsWith("in.(")){
      const xs=v.slice(4,-1).split(","); const placeholders=xs.map(x=>{bindings.push(x.replace(/^"|"$/g,"")); return "$"+bindings.length;});
      filters.push(col+" in ("+placeholders.join(",")+")");
    } else {
      // Range filters for the availability query.
      const m=/^(gte|lt)\.(.+)$/.exec(v);assert.ok(m,v);
      bindings.push(m[2]); filters.push(col+(m[1]==="gte"?">=":"<")+"$"+bindings.length);
    }
  }
  const where=filters.length?" where "+filters.join(" and "):"";
  let rows;
  if(method==="PATCH"){
    assert.equal(endpoint,"onix_checkout_orders"); const x=JSON.parse(init.body);
    bindings.push(JSON.stringify(x.payment_ui));
    rows=(await db.query("update public.onix_checkout_orders set payment_ui=$"+bindings.length+"::jsonb"+where+" returning *",bindings)).rows;
  } else {
    assert.equal(method,"GET");
    const order=url.searchParams.get("order")?.split(".");
    const orderBy=order&&idFields.test(order[0])?" order by "+order[0]+(order[1]==="desc"?" desc":" asc"):"";
    const limit=url.searchParams.get("limit");
    rows=(await db.query("select to_jsonb(f) data from (select * from public."+endpoint+where+orderBy+(limit&&/^\d+$/.test(limit)?" limit "+limit:"")+") f",bindings)).rows.map(r=>r.data);
  }
  const accept=new Headers(init.headers).get("accept");
  return ok(accept?.includes("vnd.pgrst.object")?(rows[0]??null):rows);
};
globalThis.fetch=(...args)=>fixtureFetch(...args).catch(err=>{console.error("Fixture transport rejected:",err.message);throw err;});
async function load(source){
  const result=await build({entryPoints:[source],absWorkingDir:process.cwd(),bundle:true,write:false,format:"cjs",platform:"node",plugins:[{
    name:"fixture-supabase-resolver",setup(b){
      b.onResolve({filter:/^npm:@supabase\/supabase-js/}, ({path:p})=>({path:require.resolve(p.endsWith("/cors")?"@supabase/supabase-js/cors":"@supabase/supabase-js"),external:true}));
      b.onResolve({filter:/^npm:web-push@/},()=>({path:"fixture-web-push",namespace:"fixture"}));
      b.onLoad({filter:/fixture-web-push/,namespace:"fixture"},()=>({contents:"export default {sendNotification:(...args)=>globalThis.onixFixturePush(...args)};"}));
    },
  }]});
  const mod={exports:{}};
  new Function("require","module","exports",result.outputFiles[0].text)(require,mod,mod.exports);
  return mod.exports;
}
const checkoutURL="https://abcdefghijklmnopqrst.supabase.co/functions/v1/onix-checkout";
const browser = (f,body, query="") => edge(new Request(checkoutURL+query,{method:"POST",headers:{origin:runtime.ONIX_CHECKOUT_STAGING_ORIGIN},
  body:JSON.stringify({requestId:f.req,proof:f.proof,...body})}));
function hook(f, signed, claim) {
  const ts=String(Math.floor(Date.now()/1000)), requestId="fixture-reference";
  const sig=signed?createHmac("sha256",runtime.MP_TEST_WEBHOOK_SECRET).update(`id:${f.provider.toLowerCase()};request-id:${requestId};ts:${ts};`).digest("hex"):"0".repeat(64);
  return edge(new Request(checkoutURL+"?type=order&data.id="+f.provider,{method:"POST",headers:{
    "x-signature":`ts=${ts},v1=${sig}`,"x-request-id":requestId,
  },body:JSON.stringify({status:claim})}));
}
const sweep = () => edge(new Request(checkoutURL,{method:"POST",headers:{authorization:"Bearer "+runtime.ONIX_CHECKOUT_STAGING_SWEEP_SECRET}}));

try{
  await db.exec(`
    create role service_role bypassrls; create role anon; create role authenticated;
    create table public.reservas(id uuid primary key,nome text,data_viagem date,passageiros int,cupom_aplicado text,valor_com_desconto numeric,destino text,status text);
    create table public.reserva_passeios(emissao_id uuid,tour_key text,data_viagem date,ordem int,codigo_passeio text,nome_snapshot text,horario_snapshot text,template_key text);
    create table public.reserva_voucher_emissoes(id uuid primary key,reserva_id uuid,request_id uuid,request_proof_hash text,status text,codigo_reserva text,idioma text,total_pessoas int,request_expires_at timestamptz);
    create table public.reserva_voucher_acessos(emissao_id uuid,token_hash text,revogado_em timestamptz);
    create table public.reservation_seat_confirmations(reservation_id uuid);
    create table public.booking_terms_acceptances(reserva_id uuid,tour_keys jsonb,accepted_at timestamptz,context text default 'reservation');
    create table public.onix_checkout_review_selections(issuance_id uuid primary key,selection jsonb);
    create table public.tours(key text,ativo boolean,preco numeric);
    create table public.onix_android_booking_push(slot int primary key,endpoint text,p256dh text,auth text);
    insert into public.tours values('escuna',true,70);
  `);
  const migrations="supabase/migrations";
  const m=(await readdir(migrations)).find(x=>x.endsWith("_onix_checkout_slots.sql"));
  assert.ok(m);
  await db.exec(await readFile(path.join(migrations,"20261218224000_onix_departure_admin.sql"),"utf8"));
  const {rows:[keptSlot]}=await db.query("select id,remaining,revision from public.onix_checkout_set_slot('buggy','2099-11-29T15:00:00Z',15,null)");
  assert.equal((await db.query("select to_regclass('public.onix_checkout_orders') as orders")).rows[0].orders,null);
  await db.exec(await readFile(path.join(migrations,m),"utf8"));
  assert.deepEqual((await db.query("select id,remaining,revision from public.onix_checkout_slots where id=$1",[keptSlot.id])).rows,[keptSlot]);
  console.log("PASS: independent empty ADM agenda, later checkout migration preserves the operator-entered revision and seats.");
  const {rows:[{id:earlierSlot}]}=await db.query("select id from public.onix_checkout_set_slot('escuna',$1,4,null)",[date+"T13:00:00Z"]);
  const {rows:[{id:slot}]}=await db.query("select id from public.onix_checkout_set_slot('escuna',$1,4,null)",[slotTime]);
  for(const f of fixtures){
    await db.query("insert into public.reservas values($1,'Cliente Exemplo',$2,1,null,77,'Escuna fictícia','pendente')",[f.id,date]);
    await db.query("insert into public.reserva_voucher_emissoes values($1,$2,$3,$4,'issued','TESTE001','pt',1,now()+interval '2 hours')",[f.v,f.id,f.req,sha("onix-voucher-request-v1:"+f.proof)]);
    await db.query("insert into public.reserva_passeios values($1,'escuna',$2,1,'TESTE-ESC','Escuna fictícia','A confirmar','escuna')",[f.v,date]);
    await db.query("insert into public.reserva_voucher_acessos values($1,$2,null)",[f.v,sha(f.token)]);
    await db.query("insert into public.booking_terms_acceptances(reserva_id,tour_keys,accepted_at) values($1,'[\"escuna\"]',now())",[f.id]);
  }
  await load("supabase/functions/onix-checkout/index.ts");
  assert.equal(typeof edge,"function");
  // Read-only options through the real function, tested against database
  // rows for every structured form, before any fake provider call.
  const selectionDate="2099-12-02";
  const catalogKeys=["escuna","catamara","buggy","mergulho","jardineira","arraial","cabofrio","almoco","lancha","cms_somente_whatsapp"];
  let n=30;
  for (const key of catalogKeys) {
    n++;
    if (key!=="escuna") await db.query("insert into public.tours values($1,true,70)",[key]);
    const f={id:mk(n),req:mk(n+100),v:mk(n+200),proof:n.toString(16).padStart(64,"a")};
    await db.query("insert into public.reservas values($1,'Grupo Exemplo',$2,3,null,210,$3,'pendente')",[f.id,selectionDate,key]);
    await db.query("insert into public.reserva_voucher_emissoes values($1,$2,$3,$4,'issued','TESTE002','pt',3,now()+interval '2 hours')",[f.v,f.id,f.req,sha("onix-voucher-request-v1:"+f.proof)]);
    await db.query("insert into public.reserva_passeios values($1,$2,$3,1,'TESTE-CAT','Passeio fictício','A confirmar',null)",[f.v,key,selectionDate]);
    if (["lancha","cms_somente_whatsapp"].includes(key)) {
      const blocked=await browser(f,{action:"options"});
      assert.equal(blocked.status,409,key);
      assert.equal((await blocked.json()).error,"purchase_unavailable",key);
      continue;
    }
    const unbounded=key==="almoco";
    let equalSlot=null;
    if (!unbounded) {
      await db.query("select id from public.onix_checkout_set_slot($1,$2,2,null)",[key,selectionDate+"T13:00:00Z"]);
      const {rows:[{id}]}=await db.query("select id from public.onix_checkout_set_slot($1,$2,3,null)",[key,selectionDate+"T15:00:00Z"]);
      equalSlot=id;
      await db.query("select id from public.onix_checkout_set_slot($1,$2,8,null)",[key,"2099-12-03T13:00:00Z"]);
    }
    const available=await browser(f,{action:"options"});
    assert.equal(available.status,200,key);
    const options=await available.json();
    assert.deepEqual(options.needed,unbounded?[]:[key],key);
    assert.deepEqual(options.slots?.map(slot=>slot.id),unbounded?[]:[equalSlot],key);
    await db.query("update public.tours set ativo=false where key=$1",[key]);
    assert.equal((await browser(f,{action:"options"})).status,409,key+" inactive");
    await db.query("update public.tours set ativo=true, preco=0 where key=$1",[key]);
    assert.equal((await browser(f,{action:"options"})).status,409,key+" no price");
    await db.query("update public.tours set preco=70 where key=$1",[key]);
  }
  assert.equal(postCount,0);
  assert.equal(getCount,0);
  console.log("PASS: eight tours, active price, exact group seats and local date; lunch cap-exempt, Lancha and CMS-only excluded without calling provider.");
  runtime.ONIX_CHECKOUT_CAPTURE_REVIEW="isolated-review-v1";
  const captured=fixtures[0];
  const eligibility=await browser(captured,{action:"options"});
  assert.equal(eligibility.status,409);
  assert.equal((await eligibility.json()).error,"selection_unverified");
  await db.query("insert into public.onix_checkout_review_selections values($1,$2::jsonb)",[
    captured.v,JSON.stringify({version:1,date,tourKeys:["escuna"],adults:1,childAges:[],packageKey:null,qrKey:null,method:"credit"}),
  ]);
  assert.equal((await browser(captured,{action:"options"})).status,200);
  const tryStart={action:"start",method:"credit",ages:[],expectedCents:7700,slotIds:[slot],email:"nobody@example.test"};
  for(const change of [{qrKey:"qr5"},{ages:[8]},{method:"pix"},{packageKey:"other-pack"}]){
    const rejected=await browser(captured,{...tryStart,...change});
    assert.equal(rejected.status,409);
    assert.equal((await rejected.json()).error,"selection_unverified");
  }
  assert.equal(postCount,0);
  assert.equal((await db.query("select count(*)::int as n from public.onix_checkout_orders")).rows[0].n,0);
  delete runtime.ONIX_CHECKOUT_CAPTURE_REVIEW;
  console.log("PASS: changing party, QR, package or method after immutable review blocks attempt before any order or provider call.");
  const {handleVoucherAction}=await load("supabase/functions/_shared/vouchers.ts");
  const {createClient}=require("@supabase/supabase-js");
  const voucherDb=createClient(runtime.SUPABASE_URL,runtime.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
  const getVoucher=async token=>await (await handleVoucherAction("get_voucher",{access_token:token},voucherDb)).json();
  for (const f of fixtures){
    const opts=await (await browser(f,{action:"options"})).json();
    assert.deepEqual(opts.slots?.map(s=>s.id),[earlierSlot,slot],JSON.stringify(opts));
    const res=await browser(f,{action:"start",method:"credit",ages:[],expectedCents:7700,slotIds:[slot],email:"nobody@example.test"});
    const started=await res.json();assert.equal(res.status,200,JSON.stringify(started));
    assert.equal(started.checkout.state,"pending");
    assert.equal(started.checkout.instructions.creditUrl,"https://www.mercadopago.com.br/checkout/test-fake-only");
    const pendingVoucher=(await getVoucher(f.token)).voucher;
    assert.equal(pendingVoucher.payment_status,"pending");
    assert.ok(!JSON.stringify(pendingVoucher).includes("nobody@example.test"));
    assert.ok(!JSON.stringify(started).includes("nobody@example.test"));
    assert.equal((await db.query("select email from public.onix_checkout_receipt_recipients where order_id=$1",[f.req])).rows[0].email,"nobody@example.test");
    await assert.rejects(db.query("select public.onix_checkout_hold($1,$2,$3,7700,1,'credit',array[$4]::uuid[],$5)",
      [f.req,f.id,sha("onix-checkout-proof-v1:"+f.proof),slot,"other@example.test"]),/checkout_request_conflict/);
  }
  assert.equal(postCount,3); // one order per reservation.
  for (const role of ["anon","authenticated"]) {
    assert.equal((await db.query("select has_table_privilege($1,'public.onix_checkout_receipt_recipients','SELECT') as allowed",[role])).rows[0].allowed,false);
    assert.equal((await db.query("select has_function_privilege($1,'public.onix_checkout_claim_sweep(integer)','EXECUTE') as allowed",[role])).rows[0].allowed,false);
  }
  const [a,b,c]=fixtures;
  assert.equal((await browser(a,{action:"status"},"?status=approved")).status,200);
  assert.equal((await getVoucher(a.token)).voucher.payment_status,"pending");
  const gets=getCount;
  assert.equal((await hook(a,false,"paid")).status,401);
  assert.equal(getCount,gets);
  assert.equal((await hook(a,true,"paid")).status,200);
  assert.equal((await getVoucher(a.token)).voucher.payment_status,"pending"); // signed event not payment evidence
  a.providerState="processed";
  assert.equal((await hook(a,true,"pending")).status,200);
  assert.equal((await hook(a,true,"paid")).status,200);
  assert.equal((await getVoucher(a.token)).voucher.payment_status,"paid");
  assert.equal((await getVoucher(a.token)).voucher.reservation_code,"TESTE001");
  assert.equal((await getVoucher("f".repeat(64))).ok,false);
  b.providerState="processed";
  c.providerState="processed";c.wrongAmount=true;
  assert.deepEqual(await (await sweep()).json(),{ok:true,reconciled:2,remaining:0});
  const closedTabVoucher=(await getVoucher(b.token)).voucher;
  assert.equal(closedTabVoucher.payment_status,"paid");
  assert.equal(Date.parse(closedTabVoucher.items[0].departure_at),Date.parse(slotTime));
  const {paidVoucherTourLine,voucherDepartureTime}=await load("src/lib/voucherDeparture.ts");
  assert.equal(voucherDepartureTime(closedTabVoucher.items[0].departure_at),"14:00");
  assert.equal(paidVoucherTourLine(closedTabVoucher.items[0]),"Escuna fictícia às 14:00");
  assert.equal(paidVoucherTourLine({name:"Almoço sem horário"}),"Almoço sem horário");
  console.log("PASS: second same-day departure survives closed-tab approval and matches the voucher and WhatsApp in Búzios time.");
  assert.equal((await db.query("select remaining from public.onix_checkout_slots where id=$1",[earlierSlot])).rows[0].remaining,4);
  assert.equal((await getVoucher(c.token)).voucher.payment_status,"payment_review");
  const {rows}=await db.query("select event,count(*)::int n from public.onix_checkout_events group by event order by event");
  assert.deepEqual(rows,[{event:"admin_paid",n:2},{event:"admin_payment_review",n:1},{event:"customer_paid",n:2}]);
  assert.equal((await db.query("select remaining from public.onix_checkout_slots where id=$1",[slot])).rows[0].remaining,1);
  assert.equal(postCount,3);
  const {drainCheckoutNotices}=await load("supabase/functions/_shared/checkoutNoticeQueue.ts");
  const noticeStore={
    claim:async (lease,limit)=>(await db.query("select * from public.onix_checkout_claim_notices($1,$2)",[lease,limit])).rows,
    finish:async (n,lease,accepted)=>(await db.query("select public.onix_checkout_finish_notice($1,$2,$3,$4) x",
      [n.order_id,n.event,lease,accepted])).rows[0].x,
  };
  const seen=new Map();
  const dryTransport=async (n,eventId)=>{
    const order=await db.query("select state from public.onix_checkout_orders where id=$1",[n.order_id]);
    assert.equal(order.rows[0].state,n.event==="admin_payment_review"?"payment_review":"paid");
    seen.set(eventId,(seen.get(eventId)??0)+1);
    return n.order_id===b.req&&n.event==="customer_paid"&&n.dispatch_attempts===1?"retry":"accepted";
  };
  const workers=await Promise.all([drainCheckoutNotices(noticeStore,dryTransport),drainCheckoutNotices(noticeStore,dryTransport)]);
  assert.equal(workers.reduce((acc,r)=>acc+r.accepted,0),4);
  assert.equal(workers.reduce((acc,r)=>acc+r.retry,0),1);
  assert.equal(seen.size,5);
  assert.equal((await drainCheckoutNotices(noticeStore,dryTransport)).claimed,0);
  await db.query("update public.onix_checkout_events set next_attempt_at=now() where order_id=$1 and event='customer_paid'",[b.req]);
  assert.deepEqual(await drainCheckoutNotices(noticeStore,dryTransport),{claimed:1,accepted:1,retry:0});
  assert.equal(seen.get(`onix:${b.req}:customer_paid`),2);
  assert.equal((await db.query("select count(*)::int n from public.onix_checkout_events where dispatched_at is not null")).rows[0].n,5);
  assert.equal((await drainCheckoutNotices(noticeStore,dryTransport)).claimed,0);
  console.log("PASS: the persisted notice queue claims each event once per lease; simulated temporary failure retries with the same id, without any real notifications.");
  // Use actual worker and service worker; intercept only the external push transport.
  const sent=[];
  const topics=[];
  globalThis.onixFixturePush=async (subscription,body,settings)=>{
    assert.equal(subscription.endpoint,"https://fcm.googleapis.com/fcm/send/FIXTURE_ONLY");
    const parsed=JSON.parse(body);
    assert.deepEqual(Object.keys(parsed).sort(),["id","kind"]);
    assert.equal(settings.urgency,"high");
    assert.match(settings.topic,/^[A-Za-z0-9_-]{32}$/);
    topics.push(settings.topic);
    sent.push(parsed);
  };
  await db.query("insert into public.onix_android_booking_push values(1,$1,$2,$3)",
    ["https://fcm.googleapis.com/fcm/send/FIXTURE_ONLY","B"+"a".repeat(86),"a".repeat(22)]);
  await db.query("update public.onix_checkout_events set dispatched_at=null,next_attempt_at=now() where order_id in ($1,$2) and event<>'customer_paid'",[a.req,c.req]);
  await load("supabase/functions/onix-checkout-android/index.ts");
  const androidURL="https://abcdefghijklmnopqrst.supabase.co/functions/v1/onix-checkout-android";
  const notify=(yes)=>edge(new Request(androidURL,{method:"POST",headers:{authorization:"Bearer "+(yes?runtime.ONIX_CHECKOUT_STAGING_SWEEP_SECRET:"wrong")}}));
  assert.equal((await notify(false)).status,401);
  runtime.ONIX_CHECKOUT_STAGING_ANDROID_ENDPOINT_SHA256="0".repeat(64);
  assert.deepEqual(await (await notify(true)).json(),{ok:false,claimed:2,accepted:0,retry:2});
  assert.equal(sent.length,0);
  runtime.ONIX_CHECKOUT_STAGING_ANDROID_ENDPOINT_SHA256=sha("https://fcm.googleapis.com/fcm/send/FIXTURE_ONLY");
  await db.query("update public.onix_checkout_events set next_attempt_at=now() where order_id in ($1,$2) and event<>'customer_paid'",[a.req,c.req]);
  assert.deepEqual(await (await notify(true)).json(),{ok:true,claimed:2,accepted:2,retry:0});
  assert.deepEqual(await (await notify(true)).json(),{ok:true,claimed:0,accepted:0,retry:0});
  assert.deepEqual(sent.map(p=>p.kind).sort(),["payment_paid","payment_review"]);
  assert.equal(new Set(topics).size,2);
  const listeners=new Map(),rendered=[];
  const fakeSelf={addEventListener:(event,fn)=>listeners.set(event,fn),registration:{showNotification:(title,opts)=>{
    rendered.push({title,body:opts.body,tag:opts.tag,renotify:opts.renotify});return Promise.resolve();
  }}};
  runInNewContext(await readFile("public/onix-android-booking-sw.js","utf8"),{self:fakeSelf});
  for(const p of sent){
    let job;
    listeners.get("push")({data:{json:()=>({...p,clientFirstName:"Cliente fictícia"})},waitUntil:x=>{job=x;}});
    await job;
  }
  assert.deepEqual(rendered.map(n=>n.title).sort(),["Pagamento aprovado","Pagamento em análise"]);
  assert.ok(rendered.every(n=>n.tag.startsWith("onix-payment-")&&!n.renotify&&!/Cliente/.test(n.body)));
  runtime.ONIX_CHECKOUT_STAGING_ANDROID="";
  assert.equal((await notify(true)).status,404);
  assert.equal(sent.length,2);
  console.log("PASS: the sandbox worker delivers only a no-PII payment payload to a mock FCM transport; service worker renders both notices without an open tab.");
  // All initial provider calls can fail without starving rows beyond the first
  // ten: the job has already marked its attempt before making the network call.
  for (let i=0;i<12;i++) {
    const reservation=mk(500+i), req=mk(600+i);
    await db.query("insert into public.reservas values($1,'Fila fictícia',$2,1,null,77,'Escuna fictícia','pendente')",[reservation,date]);
    await db.query("select public.onix_checkout_hold($1,$2,$3,7700,1,'credit',array[]::uuid[],$4)",
      [req,reservation,"e".repeat(64),"queue@example.test"]);
    await db.query("update public.onix_checkout_orders set gateway_order_id=$2 where id=$1",[req,"ORDTST"+String(i).padStart(26,"0")]);
  }
  const firstBatch=(await db.query("select id from public.onix_checkout_claim_sweep(10)")).rows;
  const secondBatch=(await db.query("select id from public.onix_checkout_claim_sweep(10)")).rows;
  assert.equal(firstBatch.length,10);
  assert.equal(secondBatch.length,2);
  assert.equal(new Set(firstBatch.concat(secondBatch).map(r=>r.id)).size,12);
  await db.query("update public.onix_checkout_orders set sweep_attempt_at=now()-interval '51 seconds' where id=$1",[firstBatch[0].id]);
  assert.deepEqual((await db.query("select id from public.onix_checkout_claim_sweep(10)")).rows,[firstBatch[0]]);
  console.log("PASS: private receipt address is bound to the order; overlapping job batches rotate stalled orders without starvation.");
  // Exercise the real Edge entry point in production-verify mode, without
  // network traffic or credentials; every unexpected fetch fails the test.
  runtime.ONIX_CHECKOUT_ENABLE="production-verify";
  runtime.SUPABASE_URL="https://c--1eaf1cd2-2ebb-4b13-9f25-b9fc97ce7071-prod.lovable.cloud";
  runtime.Pagamento_Mercado_Pago="APP_USR-local-fixture-only";
  runtime.ONIX_CHECKOUT_PRODUCTION_SELLER_ID="987654";
  let liveGets=0;
  globalThis.fetch=async (url, init)=>{
    assert.equal(url,"https://api.mercadolibre.com/users/me");
    assert.equal(init.method,"GET");
    assert.equal(init.body,undefined);
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer "+runtime.Pagamento_Mercado_Pago);
    liveGets++;
    return ok({id:987654,site_id:"MLB",tags:["normal"]});
  };
  await load("supabase/functions/onix-checkout/index.ts");
  const adminPayload=Buffer.from(JSON.stringify({exp:Date.now()+60_000})).toString("base64url");
  const adminToken=adminPayload+"."+createHmac("sha256","admin-auth:"+runtime.SUPABASE_SERVICE_ROLE_KEY)
    .update(adminPayload).digest("base64url");
  const liveCall=(body,origin="https://onixturismobuzios.com.br")=>edge(new Request(checkoutURL,
    {method:"POST",headers:{origin},body:JSON.stringify(body)}));
  assert.equal((await liveCall({action:"verify_connection",token:"not-an-admin"})).status,404);
  assert.equal((await liveCall({action:"start",token:adminToken})).status,404);
  assert.equal((await liveCall({action:"verify_connection",token:adminToken},"https://elsewhere.example.test")).status,404);
  assert.equal(liveGets,0);
  assert.deepEqual(await (await liveCall({action:"verify_connection",token:adminToken})).json(),
    {ok:true,connected:true,sellerPinned:true,chargingEnabled:false});
  assert.equal(liveGets,1);
  runtime.ONIX_CHECKOUT_ENABLE="sandbox-only";
  runtime.ONIX_CHECKOUT_STAGING_DB=runtime.SUPABASE_URL;
  await load("supabase/functions/onix-checkout/index.ts");
  assert.equal((await browser(fixtures[0],{action:"options"})).status,404);
  assert.equal(liveGets,1);
  console.log("PASS: production verification uses only one pinned GET, rejects unauthenticated requests and keeps order creation disabled.");
  console.log("PASS: start → signed webhook → provider GET → one database settlement → same voucher and one event per channel. Browser-return status ignored, bad signature blocked, sweep works without browser, wrong amount routed to review.");
} finally{
  await db.close();
}
