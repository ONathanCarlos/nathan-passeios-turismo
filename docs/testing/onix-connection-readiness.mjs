// Run with Node 24+; isolated fake credentials and intercepted network.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

const env={
  SUPABASE_URL:"https://tznharvftwgjpkqmxleb.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY:"local-only-test-secret",
  Pagamento_Mercado_Pago:"APP_USR-local-only-example",
};
globalThis.Deno={env:{get:k=>env[k]},serve:()=>{}};
const {handler}=await import("../../supabase/functions/onix-payment-readiness/index.ts");
const adminPayload=Buffer.from(JSON.stringify({exp:Date.now()+60_000})).toString("base64url");
const adminToken=adminPayload+"."+createHmac("sha256","admin-auth:"+env.SUPABASE_SERVICE_ROLE_KEY)
  .update(adminPayload).digest("base64url");
const call=(token,origin="https://onixturismobuzios.com.br")=>handler(new Request("https://local-function.test/",{
  method:"POST",headers:{origin},body:JSON.stringify({token}),
}));
let requests=0;
let data={id:123456,site_id:"MLB",tags:["normal"]};
globalThis.fetch=async (url,init)=>{
  assert.equal(url,"https://api.mercadolibre.com/users/me");
  assert.equal(init.method,"GET");
  assert.equal(init.body,undefined);
  assert.equal(init.redirect,"error");
  assert.equal(init.headers.Authorization,"Bearer APP_USR-local-only-example");
  requests++;
  return Response.json(data);
};
assert.equal((await call("invalid")).status,401);
assert.equal((await call(adminToken,"https://wrong.example")).status,403);
env.SUPABASE_URL="https://wrong.example";
assert.equal((await call(adminToken)).status,503);
env.SUPABASE_URL="https://tznharvftwgjpkqmxleb.supabase.co";
env.Pagamento_Mercado_Pago="TEST-local";
assert.equal((await call(adminToken)).status,503);
assert.equal(requests,0);
env.Pagamento_Mercado_Pago="APP_USR-local-only-example";
const result=await call(adminToken);
assert.deepEqual(await result.json(),{ok:true,connected:true,chargingEnabled:false});
assert.equal(result.headers.get("cache-control"),"private,no-store");
assert.equal(requests,1);
data={...data,tags:["test_user"]};
assert.equal((await call(adminToken)).status,409);
console.log("PASS: signed ADM only, correct project, one read-only production request, no IDs or secrets returned.");
