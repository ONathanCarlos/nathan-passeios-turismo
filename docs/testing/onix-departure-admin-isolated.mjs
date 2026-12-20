// Test actual admin-data Edge handler against disposable PostgreSQL and a
// mock PostgREST transport. Do not point this script at a hosted DB or gateway.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { pathToFileURL } from "node:url";
const deps=process.env.ONIX_E2E_DEPS;
assert.ok(deps,"Set ONIX_E2E_DEPS to fixture deps (esbuild, pglite, @supabase/supabase-js)");
const require=createRequire(path.join(deps,'package.json'));
const { build }=require("esbuild");
const { PGlite }=await import(pathToFileURL(require.resolve("@electric-sql/pglite")));
const runtime={ SUPABASE_URL:"https://local-departures.example.test",SUPABASE_SERVICE_ROLE_KEY:"fixture-only-thumbprint" };
const state={ requests:[], edge:null };
const sql = await readFile("supabase/migrations/20261218224116_onix_checkout_slots.sql","utf8");
const declarations=sql.match(/^create table public\.onix_checkout_slots \([\s\S]*?\n\);/m)?.[0];
const rpc=sql.match(/^create function public\.onix_checkout_set_slot\([\s\S]*?\nend \$\$;/m)?.[0];
assert.ok(declarations && rpc,"Expected current stage schema; do not silently duplicate DDL");
const headers={"content-type":"application/json"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const db=new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.tours(key text primary key,nome_pt text not null,ativo boolean not null);
    insert into public.tours values('buggy','Buggy de teste',true),('mergulho','Mergulho inativo',false),
    ('lancha','Lancha de teste',true),('almoco','Almoço de teste',true),('escuna','Escuna de teste',true);
    grant select on public.tours to service_role;
  `);
  const fixtureFetch=async(resource,init={})=>{
    const url=new URL(resource instanceof Request?resource.url:resource);
    assert.equal(url.origin,runtime.SUPABASE_URL,"fixture must never reach any external backend");
    const ep=url.pathname.replace(/^\/rest\/v1\//,"");
    state.requests.push(ep);
    const args=init.body?JSON.parse(init.body):{};
    if(ep==="rpc/confirm_reservation_seats") return json(null); // Existing manual path is intentionally outside the add-on.
    if(ep==="rpc/onix_checkout_set_slot") {
      try {
        const out=await db.query("select to_jsonb(r) as data from public.onix_checkout_set_slot($1,$2,$3,$4) r",[
          args.p_tour_key,args.p_starts_at,args.p_remaining,args.p_expected_revision
        ]);
        return json(out.rows[0].data);
      } catch(err) { return json({message:err.message},409); }
    }
    if(ep==="onix_checkout_slots" && url.searchParams.get("select")==="id"){
      try { return json((await db.query("select id from public.onix_checkout_slots limit 1")).rows); }
      catch(err){ return json({message:err.message},503); }
    }
    if(ep==="onix_checkout_slots"){
      const value=(key,op)=>url.searchParams.getAll(key).find(s=>s.startsWith(op+"."))?.slice(op.length+1);
      const out=await db.query("select id,starts_at,remaining,revision from public.onix_checkout_slots where tour_key=$1 and starts_at>=$2 and starts_at<$3 order by starts_at",[
        value("tour_key","eq"),value("starts_at","gte"),value("starts_at","lt"),
      ]);
      return json(out.rows);
    }
    assert.equal(ep,"tours");
    const key=url.searchParams.get("key")?.replace(/^eq\./,"");
    const tours=(await db.query("select key,nome_pt from public.tours where ativo and ($1::text is null or key=$1) order by nome_pt",[key??null])).rows;
    return json(key?tours[0]??null:tours);
  };
  const edgeSrc=await build({
    entryPoints:["supabase/functions/admin-data/index.ts"],absWorkingDir:process.cwd(),
    write:false,bundle:true,platform:"node",format:"cjs",plugins:[{
      name:"resolve-supabase-fixture",setup(b){
        b.onResolve({filter:/^npm:@supabase\/supabase-js/},({path:p})=>({
          path:require.resolve(p.endsWith("/cors")?"@supabase/supabase-js/cors":"@supabase/supabase-js"),external:true
        }));
      }
    }]
  });
  const oldFetch=globalThis.fetch;
  globalThis.fetch=fixtureFetch;
  try {
    runInNewContext(edgeSrc.outputFiles[0].text,{
      require,Response,URL,TextEncoder,crypto,btoa,atob,console,
      Deno:{env:{get:key=>runtime[key]},serve:f=>{state.edge=f;}},
    });
    const payload=Buffer.from(JSON.stringify({exp:Date.now()+20*60_000})).toString("base64url");
    const signature=createHmac("sha256","admin-auth:"+runtime.SUPABASE_SERVICE_ROLE_KEY).update(payload).digest("base64url");
    const token=payload+"."+signature;
    const action=(body,session=token)=>state.edge(new Request(runtime.SUPABASE_URL+"/functions/v1/admin-data",{
      method:"POST",headers,body:JSON.stringify({...body,token:session})
    }));
    const adminTours={action:"checkout_slot_tours"};
    const list={action:"checkout_slots_for_day",tour_key:"buggy",date:"2099-11-30"};
    const create={action:"checkout_slot_save",tour_key:"buggy",date:list.date,time:"14:30",remaining:15,expected_revision:null};
    const originalConfirm={action:"confirm_seats",tour_key:"escuna",date:list.date,id:"77777777-1111-4111-8111-111111111111",confirm:true,adults:1,children:0};
    assert.equal((await action(adminTours,"not-valid")).status,401);
    // Editor is independent both directions: a payment stock flag cannot switch it on.
    runtime.ONIX_CHECKOUT_SLOTS_ENABLE="1";
    assert.equal((await action(adminTours)).status,404);
    assert.equal((await action(create)).status,404);
    assert.deepEqual(state.requests,[]);
    delete runtime.ONIX_CHECKOUT_SLOTS_ENABLE;
    runtime.ONIX_DEPARTURE_ADMIN_ENABLE="1";
    const missing=await action(adminTours);
    assert.equal(missing.status,503);
    assert.equal((await missing.json()).error,"departure_schema_unavailable");
    // Install only the same empty table and CAS function. No checkout orders,
    // receipt addresses, push, scheduler, slot seeds or customer tables.
    await db.exec(declarations+rpc+`
      alter table public.onix_checkout_slots enable row level security;
      revoke all on public.onix_checkout_slots from public,anon,authenticated;
      grant select,insert,update on public.onix_checkout_slots to service_role;
      revoke execute on function public.onix_checkout_set_slot(text,timestamptz,integer,bigint) from public,anon,authenticated;
      grant execute on function public.onix_checkout_set_slot(text,timestamptz,integer,bigint) to service_role;
      set role service_role;
    `);
    assert.deepEqual((await (await action(adminTours)).json()).tours.map(t=>t.key),["buggy","escuna"]);
    assert.deepEqual((await (await action(list)).json()).slots,[]);
    assert.equal((await action({...create,tour_key:"lancha"})).status,400);
    assert.equal((await action({...create,tour_key:"mergulho"})).status,409);
    assert.equal((await action({...create,time:"24:00"})).status,400);
    assert.equal((await action({...create,remaining:undefined})).status,400);
    assert.equal((await action(create)).status,200);
    const slots=(await (await action(list)).json()).slots;
    assert.equal(slots.length,1);
    assert.equal(slots[0].remaining,15);
    assert.equal(slots[0].time,"14:30");
    assert.equal(slots[0].starts_at,"2099-11-30T17:30:00.000Z");
    const close={...create,remaining:0,expected_revision:Number(slots[0].revision)};
    assert.equal((await action(close)).status,200);
    assert.equal((await action(close)).status,409);
    assert.equal((await (await action(list)).json()).slots[0].remaining,0);
    assert.equal((await action(originalConfirm)).status,200);
    assert.equal(state.requests.at(-1),"rpc/confirm_reservation_seats");
    assert.ok(!state.requests.includes("rpc/onix_checkout_manual_confirmation"));
    assert.equal((await db.query("select to_regclass('public.onix_checkout_orders') as table")).rows[0].table,null);
    for (const role of ["anon","authenticated"]) {
      await db.exec("reset role; set role "+role);
      await assert.rejects(db.query("select * from public.onix_checkout_slots"),/permission denied/);
      await assert.rejects(db.query("select public.onix_checkout_set_slot('escuna',now()+interval '1 day',1,null)"),/permission denied/);
    }
    console.log("PASS standalone ADM schedule: authorization, interlock, unseeded table, create/zero/stale, no payment tables, legacy manual route unchanged");
  } finally { globalThis.fetch=oldFetch; }
} finally { await db.close(); }
