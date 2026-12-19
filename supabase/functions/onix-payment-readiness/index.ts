import { validAdminToken } from "../_shared/adminPushAuth.ts";

// Independent of checkout. This function has no database client and cannot
// create an order, send a notice, modify inventory, or expose the credential.
const official = "https://onixturismobuzios.com.br";
const projectHosts = new Set([
  "https://c--1eaf1cd2-2ebb-4b13-9f25-b9fc97ce7071-prod.lovable.cloud",
  "https://tznharvftwgjpkqmxleb.supabase.co",
]);
const provider = "https://api.mercadolibre.com/users/me";
const headers = {
  "Access-Control-Allow-Origin": official,
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info",
  "Content-Type": "application/json",
  "Cache-Control": "private,no-store",
  "Vary": "Origin",
};
const json = (data: unknown, status: number) =>
  new Response(JSON.stringify(data), {status, headers});
const failure = (reason: string, status: number) => json({ok:false, reason},status);

export async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null,{status:origin===official?204:403,headers});
  if (req.method !== "POST") return failure("method_not_allowed",405);
  if (origin !== official) return failure("origin_not_allowed",403);
  const raw = await req.text();
  if (raw.length > 2500) return failure("invalid_request",400);
  let token: unknown;
  try { token = JSON.parse(raw)?.token; } catch { return failure("invalid_request",400); }
  if (!(await validAdminToken(token, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""))) {
    return failure("unauthorized",401);
  }
  try {
    if (!projectHosts.has(new URL(Deno.env.get("SUPABASE_URL") || "").origin)) return failure("wrong_project",503);
  } catch { return failure("wrong_project",503); }

  const credential = Deno.env.get("Pagamento_Mercado_Pago") || "";
  if (!credential.startsWith("APP_USR-") || credential !== credential.trim()) {
    return failure("production_credential_not_ready",503);
  }
  try {
    const res = await fetch(provider,{method:"GET",redirect:"error",signal:AbortSignal.timeout(8000),
      headers:{Authorization:"Bearer "+credential,Accept:"application/json"}});
    if (!res.ok) return failure("mercado_pago_unavailable",502);
    const account = await res.json();
    if (account?.site_id !== "MLB" || !/^\d{1,24}$/.test(String(account?.id)) ||
        !Array.isArray(account?.tags) || account.tags.includes("test_user")) {
      return failure("not_a_brazilian_production_account",409);
    }
    return json({ok:true,connected:true,chargingEnabled:false},200);
  } catch {
    return failure("mercado_pago_unavailable",502);
  }
}

Deno.serve(handler);
