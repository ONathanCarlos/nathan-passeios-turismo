// Isolated SQL test. Vault and net use local fixture schemas, no outbound HTTP.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
const deps=process.env.ONIX_E2E_DEPS;
assert.ok(deps,"Set ONIX_E2E_DEPS to disposable PostgreSQL dependencies");
const {PGlite}=createRequire(path.join(deps,"package.json"))("@electric-sql/pglite");
const db=new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema vault; create schema net;
    create table vault.decrypted_secrets(name text,decrypted_secret text);
    create table net.spied(id bigint generated always as identity,url text,body jsonb,headers jsonb,deadline integer);
    create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer)
      returns bigint language sql as $$
      insert into net.spied(url,body,headers,deadline) values($1,$2,$3,$4) returning id
      $$;
  `);
  await db.exec(await readFile("docs/testing/onix-checkout-sweep-scheduler.sql","utf8"));
  const origin="https://isolatedfixture00001.supabase.co", bearer="fake-only-reconciliation-bearer_0123";
  const secret=(name,value)=>db.query("insert into vault.decrypted_secrets values ($1,$2)",[name,value]);
  const tick=(target=origin)=>db.query("select onix_checkout_job.stage_tick($1) as id",[target]);
  await assert.rejects(tick(),/stage_reconcile_not_configured/);
  await secret("onix_checkout_stage_reconcile_origin",origin);
  await secret("onix_checkout_stage_reconcile_bearer",bearer);
  await assert.rejects(tick("https://otherstagefixture001.supabase.co"),/stage_reconcile_not_configured/);
  await assert.rejects(tick(origin+"/path"),/stage_reconcile_not_configured/);
  const live="https://tznharvftwgjpkqmxleb.supabase.co";
  await db.query("update vault.decrypted_secrets set decrypted_secret=$1 where name='onix_checkout_stage_reconcile_origin'",[live]);
  await assert.rejects(tick(live),/stage_reconcile_not_configured/);
  await db.query("update vault.decrypted_secrets set decrypted_secret=$1 where name='onix_checkout_stage_reconcile_origin'",[origin]);
  await secret("onix_checkout_stage_reconcile_bearer","another_fake_bearer_not_single_value");
  await assert.rejects(tick(),/stage_reconcile_not_configured/);
  await db.query("delete from vault.decrypted_secrets where decrypted_secret='another_fake_bearer_not_single_value'");
  assert.equal((await db.query("select count(*)::int as n from net.spied")).rows[0].n,0);
  assert.equal(String((await tick()).rows[0].id),"1");
  const outbound=(await db.query("select * from net.spied")).rows[0];
  assert.equal(outbound.url,origin+"/functions/v1/onix-checkout");
  assert.deepEqual(outbound.body,{action:"reconcile_existing"});
  assert.equal(outbound.headers.Authorization,"Bearer "+bearer);
  assert.equal(outbound.headers["X-Onix-Sweep"],"v1");
  assert.equal(outbound.deadline,10000);
  for(const role of ["anon","authenticated","service_role"]){
    await db.exec("reset role; set role "+role);
    await assert.rejects(tick(),/permission denied/);
  }
  console.log("PASS scheduler enqueue: pinned staging target, no credentials in result, deny live/duplicates/non-operator.");
}finally{await db.close()}
