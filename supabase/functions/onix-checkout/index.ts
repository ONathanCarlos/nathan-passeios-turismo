import { confirmedBeforeHold } from "../_shared/checkoutStartOutcome.ts";
import { bindCheckoutSelection } from "../_shared/checkoutSelection.ts";
import { allowCheckoutReviewCapture } from "../_shared/checkoutReviewCapture.ts";
import { createClient } from "npm:@supabase/supabase-js@2.105.4";
import { resolveCatalogPurchase, type CatalogPackage, type CatalogTour, type PromoRow } from "../_shared/checkoutCatalog.ts";
import { validAdminToken } from "../_shared/adminPushAuth.ts";
import { productionReadGateway, sandboxGateway } from "../_shared/checkoutGateway.ts";
import { cents, validOrderWebhook } from "../_shared/checkoutOrder.ts";
import { isConfiguredCheckoutTour, requiresCheckoutSlot } from "../_shared/checkoutQuote.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const backend = env("SUPABASE_URL");
const secret = env("SUPABASE_SERVICE_ROLE_KEY");
const liveOrigin = "https://onixturismobuzios.com.br";
const liveBackends = new Set([
  "https://c--1eaf1cd2-2ebb-4b13-9f25-b9fc97ce7071-prod.lovable.cloud",
  "https://tznharvftwgjpkqmxleb.supabase.co",
]);
const mode = env("ONIX_CHECKOUT_ENABLE");
const production = mode === "production-verify" || mode === "production-reconcile-only";
const origin = production ? liveOrigin : env("ONIX_CHECKOUT_STAGING_ORIGIN");
const authz = ["authorization","apikey","content-type","x-client-info"];
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store",
    "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": authz.join(","),
    "Access-Control-Allow-Methods": "POST,OPTIONS", "Vary": "Origin" },
});
function allowed() {
  try {
    const front = new URL(origin), db = new URL(backend);
    if (production) return !!secret && liveBackends.has(db.origin);
    return mode === "sandbox-only" && !!secret && !liveBackends.has(db.origin) &&
      front.origin === origin && front.protocol === "https:" && db.protocol === "https:" &&
      db.origin === env("ONIX_CHECKOUT_STAGING_DB") &&
      !db.hostname.includes("tznharvftwgjpkqmxleb") &&
      !/(^|\.)(onixturismobuzios|nathanturismo)\.com\.br$/i.test(front.hostname);
  } catch { return false; }
}
const U = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const P = /^[a-f0-9]{64}$/;
type Obj = Record<string, unknown>;
const isoDay = (dt: string) => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(dt));
const enc = new TextEncoder();
const hash = async (prefix: string, data: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(prefix+data))),v=>v.toString(16).padStart(2,"0")).join("");
class CheckoutFailure extends Error { constructor(message: string, readonly status = 409) {super(message);} }
function reject(message: string, status?: number): never { throw new CheckoutFailure(message, status); }
async function read<T>(a: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const {data,error} = await a;
  if (error) {
    if (["slot_unavailable","insufficient_seats","departure_too_soon","checkout_request_conflict"].includes(error.message)) reject(error.message);
    reject("checkout_storage_unavailable",503);
  }
  return data as T;
}
type OrderRow = {
  id: string; reservation_id: string; proof_hash: string; external_reference: string; method: "pix" | "credit";
  state: "pending" | "paid" | "closed" | "payment_review"; gateway_order_id: string | null;
  payment_ui: unknown; total_cents: number; hold_until: string;
};
type Issuance = { id: string; reserva_id: string; request_expires_at: string; total_pessoas: number };
type Reservation = { data_viagem: string; passageiros: number; cupom_aplicado: string | null; valor_com_desconto: number;
  destino: string; status: string; };
type Slot = { id: string; tour_key: string; starts_at: string; remaining: number; };
type Item = { tour_key: string; data_viagem: string };
const asCustomer = (row: OrderRow) => ({ state: row.state, totalCents: row.total_cents, method: row.method, expiresAt: row.hold_until,
  instructions: row.state === "pending" && new Date(row.hold_until).getTime()>Date.now() ? row.payment_ui : null });

Deno.serve(async req => {
  if (!allowed()) return new Response("Unavailable",{status:404});
  const hook = new URL(req.url).searchParams.has("data.id");
  const browser = req.headers.get("origin") === origin;
  if (req.method === "OPTIONS" && browser) return response({});
  if (req.method !== "POST") return response({ ok:false },405);
  let canReportNoStart = false;
  try {
    const productionGateway = () => productionReadGateway(env("Pagamento_Mercado_Pago"), env("ONIX_CHECKOUT_PRODUCTION_SELLER_ID"));
    if (production && browser) {
      const raw = await req.text();
      if (raw.length > 2500) reject("invalid_request",400);
      const data = JSON.parse(raw);
      if (!data || data.action !== "verify_connection" || !(await validAdminToken(data.token,secret))) reject("not_available",404);
      const verified = await productionGateway();
      return response({ok:true,connected:true,sellerPinned:verified.sellerPinned,chargingEnabled:false});
    }
    // In production only independently confirmed existing orders may be
    // reconciled; checkout cannot create orders even if a browser calls it.
    if (production && mode !== "production-reconcile-only") reject("not_available",404);
    const db = createClient(backend,secret,{auth:{persistSession:false,autoRefreshToken:false}});
    const gateway = () => sandboxGateway(env("MP_TEST_ACCESS_TOKEN"), fetch, {
      create: env("ONIX_CHECKOUT_STAGING_CREATE"), sellerId: env("ONIX_CHECKOUT_STAGING_SELLER_ID"), returnOrigin: origin,
    });
    const findOrder = (column: "id" | "gateway_order_id", value: string) =>
      read<OrderRow | null>(db.from("onix_checkout_orders").select("*").eq(column,value).maybeSingle());
    const record = (id: string, providerId: string, state: string) =>
      read<OrderRow>(db.rpc("onix_checkout_record_result",{p_id:id,p_provider_order:providerId,p_result:state}));
    const refresh = async (row: OrderRow) => {
      if (!row.gateway_order_id) reject("waiting_for_order_attachment",503);
      const result = await (await (production ? productionGateway() : gateway())).read({gatewayId:row.gateway_order_id, externalReference:row.external_reference,
        totalCents:row.total_cents, method:row.method});
      return record(row.id,row.gateway_order_id,result.result);
    };
    if (hook) {
      const id = await validOrderWebhook(req, env(production ? "ONIX_CHECKOUT_PRODUCTION_WEBHOOK_SECRET" : "MP_TEST_WEBHOOK_SECRET"));
      if (!id || (production && !/^ORD[A-Z0-9]{26}$/.test(id))) reject("invalid_signature",401);
      const row = await findOrder("gateway_order_id",id);
      if (!row) reject("waiting_for_order_attachment",503);
      await refresh(row);
      return response({ok:true});
    }
    // Scheduler uses a verifier separate from shopper credentials.
    const scheduler = env(production ? "ONIX_CHECKOUT_PRODUCTION_SWEEP_SECRET" : "ONIX_CHECKOUT_STAGING_SWEEP_SECRET");
    if (!req.headers.has("origin") && scheduler && req.headers.get("authorization") === "Bearer " + scheduler &&
        (!production || req.headers.get("x-onix-sweep") === "v1")) {
      const jobs = await read<OrderRow[]>(db.rpc("onix_checkout_claim_sweep",{p_limit:10}));
      const runs = await Promise.allSettled(jobs.map(refresh));
      const ok = runs.filter(r=>r.status==="fulfilled").length;
      return response({ok:ok===runs.length,reconciled:ok,remaining:jobs.length-ok},ok===runs.length?200:503);
    }
    if (!browser || production) reject("origin_blocked",403);
    const raw = await req.text();
    if (raw.length>12_000) reject("invalid_checkout",400);
    let input: Obj;
    try { input = JSON.parse(raw); } catch { return response({ok:false,error:"invalid_checkout"},400); }
    if (!input || typeof input.requestId !== "string" || !U.test(input.requestId) ||
      typeof input.proof !== "string" || !P.test(input.proof)) reject("invalid_checkout",400);
    const requestId = input.requestId;
    const orderProof = await hash("onix-checkout-proof-v1:",input.proof);
    const existing = await findOrder("id",requestId);
    if (existing && existing.proof_hash !== orderProof) reject("checkout_not_found",404);
    if (input.action === "status") return response({ok:true,checkout:existing ? asCustomer(existing) : null});
    if (input.action === "start" && existing?.gateway_order_id) return response({ok:true,checkout:asCustomer(existing)});
    if (input.action !== "options" && input.action !== "start") reject("invalid_checkout",400);
    const voucherProof = await hash("onix-voucher-request-v1:",input.proof);
    const issued = await read<Issuance | null>(db.from("reserva_voucher_emissoes").select("id,reserva_id,request_expires_at,total_pessoas")
      .eq("request_id",requestId).eq("request_proof_hash",voucherProof).eq("status","issued").maybeSingle());
    if (!issued || new Date(issued.request_expires_at).getTime() <= Date.now()) reject("checkout_not_found",404);

    canReportNoStart = input.action === "start" && !existing;
    const [reservation,items] = await Promise.all([
      read<Reservation | null>(db.from("reservas").select("data_viagem,passageiros,cupom_aplicado,valor_com_desconto,destino,status")
        .eq("id",issued.reserva_id).maybeSingle()),
      read<Item[]>(db.from("reserva_passeios").select("tour_key,data_viagem").eq("emissao_id",issued.id).order("ordem")),
    ]);
    if (!reservation || reservation.status !== "pendente" || !items.length || items.some(i=>!isConfiguredCheckoutTour(i.tour_key))) {
      reject("purchase_unavailable");
    }
    const captureReview = allowCheckoutReviewCapture(key => Deno.env.get(key), req.headers.get("origin"));
    const facts = captureReview
      ? await read<{selection:unknown}|null>(db.from("onix_checkout_review_selections").select("selection").eq("issuance_id",issued.id).maybeSingle())
      : null;
    if (captureReview && !facts) reject("selection_unverified");
    const tours = await read<CatalogTour[]>(db.from("tours").select("key,ativo,preco").in("key",items.map(i=>i.tour_key)));
    if (items.some(item => !tours.some(tour => tour.key === item.tour_key && tour.ativo === true && (cents(tour.preco) ?? 0) > 0))) {
      reject("purchase_unavailable");
    }
    const needed = items.filter(i=>requiresCheckoutSlot(i.tour_key)).map(i=>i.tour_key);
    const slots = needed.length ? (await read<Slot[]>(db.from("onix_checkout_slots").select("id,tour_key,starts_at,remaining")
      .in("tour_key",needed).gte("starts_at",reservation.data_viagem+"T00:00:00-03:00")
      .lt("starts_at",reservation.data_viagem+"T23:59:59.999-03:00").order("starts_at").limit(300)))
      .filter(s=>isoDay(s.starts_at)===reservation.data_viagem && s.remaining>=issued.total_pessoas &&
        new Date(s.starts_at).getTime()>Date.now()+35*60_000) : [];
    if (input.action === "options") return response({ok:true,slots,needed,test:true});
    if ((input.method!=="credit" && input.method!=="pix") || typeof input.email!=="string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) || input.email.length>200 ||
      !Array.isArray(input.ages) || !input.ages.every(a=>typeof a==="number") ||
      !Array.isArray(input.slotIds) || input.slotIds.length!==needed.length ||
      !input.slotIds.every(id=>typeof id==="string"&&U.test(id))) reject("invalid_checkout",400);
    const selected = slots.filter(s => (input.slotIds as string[]).includes(s.id));
    // The stage SDK also rechecks the same hold SQL if another shopper uses the
    // last places between options and creation. Existing retry uses same IDs.
    if (!existing && (selected.length !== needed.length || needed.some(k=>!selected.some(s=>s.tour_key===k)))) reject("insufficient_seats");
    const terms = await read<{tour_keys:string[];context?:string} | null>(db.from("booking_terms_acceptances").select("tour_keys,context")
      .eq("reserva_id",issued.reserva_id).order("accepted_at",{ascending:false}).limit(1).maybeSingle());
    let pickedPackage = input.packageKey, pickedQr = input.qrKey, pickedAges = input.ages as number[];
    if (captureReview) {
      try {
        const selection = bindCheckoutSelection({items,reservationDate:reservation.data_viagem,adults:reservation.passageiros,
          people:issued.total_pessoas,savedCoupon:reservation.cupom_aplicado,terms,stored:facts?.selection,
          requested:{ages:input.ages,packageKey:input.packageKey,qrKey:input.qrKey,method:input.method}});
        pickedPackage = selection.packageKey;
        pickedQr = selection.qrKey;
        pickedAges = selection.ages;
      } catch { reject("selection_unverified"); }
    }
    const [pack, promo] = await Promise.all([
      typeof pickedPackage==="string" && /^[a-z0-9_-]{1,120}$/i.test(pickedPackage)
        ? read<CatalogPackage|null>(db.from("pacotes").select("key,ativo,preco,tour_keys").eq("key",pickedPackage).maybeSingle()) : null,
      typeof pickedQr==="string" && /^qr(5|10|20)(-[a-z0-9_-]{1,80})?$/.test(pickedQr)
        ? read<PromoRow|null>(db.from("modais").select("key,ativo,percentual,regra").eq("key",pickedQr).maybeSingle()) : null,
    ]);
    if (pickedPackage && !pack || pickedQr && !promo) reject("price_changed_review");
    const expected = cents(input.expectedCents != null && Number.isInteger(input.expectedCents) ? Number(input.expectedCents)/100 : null);
    if (expected === null || expected !== cents(reservation.valor_com_desconto)) reject("price_changed_review");
    const lunchOnly = items.length === 1 && items[0].tour_key === "almoco" && !pack;
    if (!lunchOnly && (!terms || !Array.isArray(terms.tour_keys) || items.some(i=>!terms.tour_keys.includes(i.tour_key)))) reject("terms_unverified");
    let quote;
    try {
      quote = resolveCatalogPurchase({items,tours,package:pack,qr:promo,savedDate:reservation.data_viagem,
        savedPeople:issued.total_pessoas,savedAdults:reservation.passageiros,savedCoupon:reservation.cupom_aplicado,
        ages:pickedAges,method:input.method,shownCents:expected});
    } catch { reject("price_changed_review"); }
    // Reject a live seller credential before holding inventory.
    if (env("ONIX_CHECKOUT_STAGING_CREATE") !== "private-test-only") reject("checkout_unavailable",503);
    const provider = await gateway();
    if (!provider.creationEnabled) reject("checkout_unavailable",503);
    // A database error or disconnect from here on can hide an accepted write.
    // Never allow clients to re-enter checkout from an ambiguous response.
    canReportNoStart = false;
    const row = await read<OrderRow>(db.rpc("onix_checkout_hold",{p_id:requestId,p_reservation_id:issued.reserva_id,
      p_proof_hash:orderProof,p_total_cents:quote.totalCents,p_people:quote.people,p_method:input.method,p_slots:input.slotIds,p_receipt_email:input.email}));
    if (row.gateway_order_id || row.state!=="pending") return response({ok:true,checkout:asCustomer(row)});
    if (Date.parse(row.hold_until)<Date.now()+30*60_000) reject("checkout_needs_review");
    const attempt = await provider.start({orderKey:row.id,lineTitle:reservation.destino,cents:row.total_cents,
      method:row.method,returnUrl:origin+"/pagamento/retorno-teste"});
    let attached = await record(row.id,attempt.orderId,"pending");
    if (attempt.instructions && attached.state==="pending") {
      const updated = await read<OrderRow|null>(db.from("onix_checkout_orders").update({payment_ui:attempt.instructions})
        .eq("id",row.id).eq("state","pending").select("*").maybeSingle());
      attached = updated ?? await findOrder("id",row.id) ?? attached;
    }
    // Even accredited responses must be confirmed by GET, never by a return URL or create response.
    const verified = await refresh(attached);
    return response({ok:true,checkout:asCustomer(verified)});
  } catch (err) {
    if (err instanceof CheckoutFailure) return response({ok:false,error:err.message,
      ...(canReportNoStart && confirmedBeforeHold(err.message,err.status) ? {startOutcome:"not_started"} : {})},err.status);
    return response({ok:false,error:"checkout_unavailable"},503);
  }
});
