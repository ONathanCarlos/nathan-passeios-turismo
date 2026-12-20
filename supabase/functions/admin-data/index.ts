import { safeAdminPaymentState, type AdminPaymentState } from "../_shared/checkoutAdminPayment.ts";
import { brasiliaSlotInstant, eligibleSlotTour, isSlotTourKey, slotDayRange, slotLocalTime } from "../_shared/checkoutAdminSlots.ts";
import { isTravelDate, isCountedTour } from "../_shared/tourAvailability.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";

// ============================================================
// admin-data — operações administrativas protegidas por token.
// ------------------------------------------------------------
// Toda chamada exige um token HMAC válido emitido por `admin-auth`.
// Após validar o token, usamos a service role para ler PII (leads,
// reservas, cupons) e gravar conteúdo do CMS — nada disso é
// acessível pelo cliente anônimo via RLS.
// ============================================================

const enc = new TextEncoder();

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

// ---- Verificação do token (mesma lógica de admin-auth) ----
const signingKey = async (): Promise<CryptoKey> => {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("ADMIN_PASSWORD") || "";
  return await crypto.subtle.importKey(
    "raw",
    enc.encode("admin-auth:" + secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
};

const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const sign = async (payload: string): Promise<string> => {
  const key = await signingKey();
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return b64url(new Uint8Array(sig));
};

const safeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

const verifyToken = async (token: string): Promise<boolean> => {
  if (typeof token !== "string" || !token.includes(".")) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = await sign(payload);
  if (!safeEqual(sig, expected)) return false;
  try {
    const j = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof j.exp === "number" && j.exp > Date.now();
  } catch {
    return false;
  }
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
    status,
  });

const CMS_TABLES = new Set([
  "tours", "pacotes", "home_content", "config_global", "modais",
]);
const CONFLICT: Record<string, string> = {
  tours: "key", pacotes: "key", home_content: "secao",
  config_global: "chave", modais: "key",
};

const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    const token = typeof body?.token === "string" ? body.token : "";

    // Toda ação exige token de admin válido
    if (!(await verifyToken(token))) {
      return json({ ok: false, error: "unauthorized" }, 401);
    }

    if (["checkout_slot_tours", "checkout_slots_for_day", "checkout_slot_save"].includes(action)) {
      if (req.method !== "POST") return json({ ok: false, error: "invalid_method" }, 405);
      // Preparing departure schedules must not change reservations, start
      // payment, or switch the legacy confirmation/WhatsApp workflow.
      const editorEnabled = Deno.env.get("ONIX_DEPARTURE_ADMIN_ENABLE") === "1";
      const existingSharedStockLookup = action === "checkout_slots_for_day" &&
        Deno.env.get("ONIX_CHECKOUT_SLOTS_ENABLE") === "1";
      if (!editorEnabled && !existingSharedStockLookup) {
        return json({ ok: false, error: "checkout_slots_disabled" }, 404);
      }

      const activeTours = () => supabase.from("tours").select("key,nome_pt").eq("ativo", true);
      if (action === "checkout_slot_tours") {
        const { error: readinessError } = await supabase.from("onix_checkout_slots").select("id").limit(1);
        if (readinessError) return json({ ok: false, error: "departure_schema_unavailable" }, 503);
        const { data, error } = await activeTours().order("nome_pt");
        if (error) return json({ ok: false, error: "checkout_slot_list_failed" }, 503);
        return json({ ok: true, tours: (data ?? []).filter(eligibleSlotTour) });
      }
      const range = slotDayRange(body.date);
      if (!range || !isSlotTourKey(body.tour_key)) return json({ ok: false, error: "invalid_input" }, 400);
      const { data: tour, error: tourError } = await activeTours().eq("key", body.tour_key).maybeSingle();
      if (tourError) return json({ ok: false, error: "checkout_slot_list_failed" }, 503);
      if (!tour || !eligibleSlotTour(tour)) return json({ ok: false, error: "tour_unavailable" }, 409);

      if (action === "checkout_slots_for_day") {
        const { data: slots, error } = await supabase.from("onix_checkout_slots")
          .select("id,starts_at,remaining,revision")
          .eq("tour_key", tour.key).gte("starts_at", range.from).lt("starts_at", range.until)
          .order("starts_at");
        if (error) return json({ ok: false, error: "checkout_slot_list_failed" }, 503);
        return json({ ok: true, slots: (slots ?? []).map((slot) => ({ ...slot, time: slotLocalTime(slot.starts_at).time })) });
      }

      const startsAt = brasiliaSlotInstant(body.date, body.time);
      const revision = body.expected_revision;
      if (!startsAt || new Date(startsAt).getTime() <= Date.now() ||
          !Number.isInteger(body.remaining) || body.remaining < 0 || body.remaining > 1000 ||
          (revision !== null && (!Number.isSafeInteger(revision) || revision < 1))) {
        return json({ ok: false, error: "invalid_input" }, 400);
      }
      const { error } = await supabase.rpc("onix_checkout_set_slot", {
        p_tour_key: tour.key, p_starts_at: startsAt, p_remaining: body.remaining, p_expected_revision: revision,
      });
      if (error?.message === "slot_changed_refresh") return json({ ok: false, error: "slot_changed_refresh" }, 409);
      if (error) return json({ ok: false, error: "checkout_slot_save_failed" }, 503);
      return json({ ok: true });
    }

    if (action === "availability_components") {
      if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) return json({ok:false,error:"invalid_input"},400);
      const {data: issues,error} = await supabase.from("reserva_voucher_emissoes").select("id").eq("reserva_id",body.id).eq("status","issued");
      if(error) return json({ok:false,error:"db_error"},500);
      const ids=(issues||[]).map(i=>i.id);
      if(!ids.length) return json({ok:true,components:[]});
      const {data: items,error: itemError}=await supabase.from("reserva_passeios").select("tour_key,data_viagem").in("emissao_id",ids);
      if(itemError) return json({ok:false,error:"db_error"},500);
      const {data: confirmations,error: confirmationError}=await supabase.from("reservation_seat_confirmations").select("tour_key,travel_date,adults,children").eq("reservation_id",body.id);
      if(confirmationError) return json({ok:false,error:"db_error"},500);
      if (Deno.env.get("ONIX_CHECKOUT_SLOTS_ENABLE") === "1") {
        const {data: scheduled,error: scheduledError} = await supabase.from("onix_checkout_manual_seats")
          .select("tour_key,travel_date,slot_id,people").eq("reservation_id",body.id);
        if(scheduledError) return json({ok:false,error:"checkout_slot_list_failed"},503);
        return json({ok:true,components:items,confirmations,scheduled});
      }
      return json({ok:true,components:items,confirmations});
    }
    if(action === "review_day_occupancy" || action === "confirm_seats") {
      const sharedStock = action === "confirm_seats" && Deno.env.get("ONIX_CHECKOUT_SLOTS_ENABLE") === "1";
      if(!(sharedStock ? isSlotTourKey(body.tour_key) : isCountedTour(body.tour_key)) || !isTravelDate(body.date)) return json({ok:false,error:"invalid_input"},400);
      let result;
      if(action === "review_day_occupancy") {
        if(!Number.isInteger(body.seats)||body.seats<0||body.seats>500) return json({ok:false,error:"invalid_input"},400);
        result=await supabase.rpc("set_tour_day_occupancy",{p_key:body.tour_key,p_date:body.date,p_seats:body.seats});
      } else {
        if(typeof body.id!=="string"||!/^[0-9a-f-]{36}$/i.test(body.id)||typeof body.confirm!=="boolean"||!Number.isInteger(body.adults)||!Number.isInteger(body.children)||body.adults<0||body.children<0||body.adults+body.children>500) return json({ok:false,error:"invalid_input"},400);
        if(sharedStock) {
          if(typeof body.slot_id!=="string"||!/^[0-9a-f-]{36}$/i.test(body.slot_id)) return json({ok:false,error:"departure_required"},409);
          result=await supabase.rpc("onix_checkout_manual_confirmation",{p_reserva:body.id,p_key:body.tour_key,
            p_date:body.date,p_slot:body.slot_id,p_adults:body.adults,p_children:body.children,p_add:body.confirm});
          if(result.error) return json({ok:false,error:"confirmation_refused",detail:result.error.message},409);
          return json({ok:true});
        }
        result=await supabase.rpc("confirm_reservation_seats",{p_id:body.id,p_key:body.tour_key,p_date:body.date,p_adults:body.adults,p_children:body.children,p_confirm:body.confirm});
      }
      if(result.error) return json({ok:false,error:"confirmation_refused",detail:result.error.message},409);
      return json({ok:true});
    }

    const limit = Math.max(1, Math.min(1000, Number(body?.limit) || 100));

    // -------------------- LEITURAS (PII) --------------------
    if (action === "list_leads") {
      const { data } = await supabase
        .from("leads").select("*")
        .order("created_at", { ascending: false }).limit(limit);
      return json({ ok: true, rows: data || [] });
    }

    if (action === "list_reservas") {
      const { data } = await supabase
        .from("reservas")
        .select("id,nome,telefone,email,destino,data_viagem,passageiros,cupom_aplicado,valor_original,valor_com_desconto,status,created_at")
        .order("created_at", { ascending: false }).limit(limit);
      const rows = data || [];
      if (!rows.length) return json({ ok: true, rows });

      const reservationIds = rows.map((row: { id: string }) => row.id);
      const { data: acceptances, error: acceptanceError } = await supabase
        .from("booking_terms_acceptances")
        .select("reserva_id,version,accepted_at")
        .in("reserva_id", reservationIds)
        .eq("context", "reservation")
        .order("accepted_at", { ascending: false }).limit(limit);
      const acceptanceByReservation = new Map<string, { version: string; accepted_at: string }>();
      if (!acceptanceError) {
        (acceptances || []).forEach((item: { reserva_id: string; version: string; accepted_at: string }) => {
          if (!acceptanceByReservation.has(item.reserva_id)) acceptanceByReservation.set(item.reserva_id, item);
        });
      }
      const { data: issuances, error: issuanceError } = await supabase
        .from("reserva_voucher_emissoes")
        .select("id,reserva_id,codigo_reserva")
        .in("reserva_id", reservationIds)
        .eq("status", "issued");
      const itemsByIssuance = new Map<string, Array<{ name: string; code: string }>>();
      if (!issuanceError && issuances?.length) {
        const issuanceIds = issuances.map((issue: { id: string }) => issue.id);
        const { data: voucherItems, error: itemsError } = await supabase
          .from("reserva_passeios")
          .select("emissao_id,nome_snapshot,codigo_passeio")
          .in("emissao_id", issuanceIds)
          .order("ordem", { ascending: true });
        if (!itemsError) {
          (voucherItems || []).forEach((item: { emissao_id: string; nome_snapshot: string; codigo_passeio: string }) => {
            const current = itemsByIssuance.get(item.emissao_id) || [];
            current.push({ name: item.nome_snapshot, code: item.codigo_passeio });
            itemsByIssuance.set(item.emissao_id, current);
          });
        }
      }
      const issuanceByReservation = new Map<string, { id: string; codigo_reserva: string | null }>();
      if (!issuanceError) {
        (issuances || []).forEach((issue: { id: string; reserva_id: string; codigo_reserva: string | null }) => {
          issuanceByReservation.set(issue.reserva_id, issue);
        });
      }
      const paymentByReservation = new Map<string, AdminPaymentState>();
      if (Deno.env.get("ONIX_CHECKOUT_ADMIN_PAYMENT_READS") === "1" && reservationIds.length) {
        const {data:payments,error:paymentsError}=await supabase.from("onix_checkout_orders")
          .select("reservation_id,state").in("reservation_id",reservationIds);
        if (!paymentsError) for (const row of payments ?? []) {
          const value=safeAdminPaymentState(row.state);
          if (value) paymentByReservation.set(row.reservation_id,value);
        }
      }
      return json({ ok: true, rows: rows.map((row: { id: string }) => {
        const issue = issuanceByReservation.get(row.id);
        return {
          ...row,
          codigo_reserva: issue?.codigo_reserva ?? null,
          voucher_items: issue ? itemsByIssuance.get(issue.id) || [] : [],
          terms_acceptance: acceptanceByReservation.get(row.id) ?? null,
          ...(paymentByReservation.has(row.id) ? {checkout_payment_status:paymentByReservation.get(row.id)} : {}),
        };
      }) });
    }

    if (action === "pending_reservation_phones") {
      const { data } = await supabase
        .from("reservas")
        .select("telefone, nome, destino, created_at")
        .eq("status", "pendente")
        .order("created_at", { ascending: false })
        .limit(limit);
      return json({ ok: true, rows: data || [] });
    }

    if (action === "admin_stats") {
      const [leads, cupons, reservas] = await Promise.all([
        supabase.from("leads").select("id", { count: "exact", head: true }),
        supabase.from("cupons").select("id", { count: "exact", head: true })
          .eq("usado", false).gte("expira_em", new Date().toISOString()),
        supabase.from("reservas").select("id", { count: "exact", head: true })
          .eq("status", "pendente"),
      ]);
      const totalLeads = leads.count ?? 0;
      const cuponsAtivos = cupons.count ?? 0;
      const reservasPendentes = reservas.count ?? 0;
      const { count: totalReservas } = await supabase
        .from("reservas").select("id", { count: "exact", head: true });
      const tr = totalReservas ?? 0;
      const conversao = totalLeads > 0 ? Math.round((tr / totalLeads) * 100) : 0;
      return json({ ok: true, stats: { totalLeads, cuponsAtivos, reservasPendentes, totalReservas: tr, conversao } });
    }

    if (action === "admin_table") {
      const { data: leads } = await supabase
        .from("leads").select("nome, telefone, email, created_at")
        .order("created_at", { ascending: false }).limit(limit);
      const phones = (leads || []).map((l: any) => l.telefone);
      const [cuponsRes, reservasRes] = await Promise.all([
        phones.length
          ? supabase.from("cupons").select("telefone, codigo, usado, expira_em").in("telefone", phones)
          : Promise.resolve({ data: [] as any[] }),
        phones.length
          ? supabase.from("reservas").select("telefone, destino, status, created_at").in("telefone", phones)
          : Promise.resolve({ data: [] as any[] }),
      ]);
      const cuponsByPhone = new Map<string, any>();
      (cuponsRes.data || []).forEach((c: any) => { if (!cuponsByPhone.has(c.telefone)) cuponsByPhone.set(c.telefone, c); });
      const reservasByPhone = new Map<string, any>();
      (reservasRes.data || []).forEach((r: any) => { if (!reservasByPhone.has(r.telefone)) reservasByPhone.set(r.telefone, r); });
      const rows = (leads || []).map((l: any) => {
        const c = cuponsByPhone.get(l.telefone);
        const r = reservasByPhone.get(l.telefone);
        return {
          nome: l.nome, telefone: l.telefone, email: l.email,
          cupom: c ? c.codigo : null, reserva: r ? r.destino : null,
          status: r ? r.status : null, created_at: l.created_at,
        };
      });
      return json({ ok: true, rows });
    }

    // -------------------- RESERVAS (admin) --------------------
    if (action === "update_reserva_status") {
      const id = typeof body?.id === "string" ? body.id : "";
      const status = body?.status === "concluida" ? "concluida" : "pendente";
      if (!id) return json({ ok: false, error: "invalid_input" }, 400);
      const { error } = await supabase.from("reservas").update({ status }).eq("id", id);
      if (error) return json({ ok: false, error: "db_error" }, 500);
      return json({ ok: true });
    }

    // -------------------- CMS (escrita) --------------------
    if (action === "cms_list") {
      const table = str(body?.table, 40);
      if (!CMS_TABLES.has(table)) return json({ ok: false, error: "invalid_table" }, 400);
      const { data, error } = await supabase.from(table).select("*");
      if (error) return json({ ok: false, error: "db_error" }, 500);
      return json({ ok: true, rows: data || [] });
    }

    if (action === "cms_upsert") {
      const table = str(body?.table, 40);
      if (!CMS_TABLES.has(table)) return json({ ok: false, error: "invalid_table" }, 400);
      const row = body?.row;
      if (!row || typeof row !== "object") return json({ ok: false, error: "invalid_input" }, 400);
      const { error } = await supabase.from(table).upsert(row, { onConflict: CONFLICT[table] });
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    if (action === "cms_delete") {
      const table = str(body?.table, 40);
      if (!CMS_TABLES.has(table)) return json({ ok: false, error: "invalid_table" }, 400);
      const id = str(body?.id, 60);
      if (!id) return json({ ok: false, error: "invalid_input" }, 400);
      const { error } = await supabase.from(table).delete().eq("id", id);
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    // -------------------- MEDIA --------------------
    if (action === "media_sign_upload") {
      const path = str(body?.path, 200);
      if (!path) return json({ ok: false, error: "invalid_input" }, 400);
      const { data, error } = await supabase.storage.from("media").createSignedUploadUrl(path);
      if (error || !data) return json({ ok: false, error: "storage_error" }, 500);
      return json({ ok: true, path: data.path, token: data.token });
    }

    if (action === "media_delete") {
      const path = str(body?.path, 300);
      if (!path) return json({ ok: false, error: "invalid_input" }, 400);
      await supabase.storage.from("media").remove([path]);
      return json({ ok: true });
    }

    return json({ ok: false, error: "unknown_action" }, 400);
  } catch (_e) {
    return json({ ok: false, error: "bad_request" }, 400);
  }
});

function str(v: unknown, max = 500): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}
