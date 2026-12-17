import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { LIVE_BOOKING_ORIGIN, verifyAndroidNotice } from "../_shared/androidBookingNotice.ts";
import { normalizeSubscription, validAdminToken } from "../admin-push-pilot/handler.ts";
import { pilotKey } from "../admin-push-pilot/key.ts";

const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const vapid = JSON.parse(pilotKey(secret, "android-live") || "null");
const db = createClient(Deno.env.get("SUPABASE_URL")!, secret, { auth: { persistSession: false } });
const table = "onix_android_booking_push";
type Row = { endpoint: string; p256dh: string; auth: string };

const readEnrollment = () => db.from(table).select("endpoint,p256dh,auth").eq("slot", 1).maybeSingle<Row>();
async function removeEnrollment(endpoint: string) {
  const { error } = await db.from(table).delete().eq("slot", 1).eq("endpoint", endpoint);
  if (error) throw new Error("remove_enrollment_failed");
}
async function send(row: Row, kind: "test" | "booking", id: string) {
  const sub = normalizeSubscription({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } });
  if (!sub || !vapid) return "unavailable";
  try {
    await webpush.sendNotification(sub, JSON.stringify({ kind, id }), {
      vapidDetails: vapid,
      TTL: kind === "test" ? 120 : 600,
      urgency: "high",
      timeout: 6500,
    });
    return "accepted";
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await removeEnrollment(sub.endpoint);
      return "expired";
    }
    console.warn("onix_android_push_not_accepted", { status: Number.isInteger(status) ? status : null });
    return "unavailable";
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const browserRequest = origin === LIVE_BOOKING_ORIGIN;
  const headers = {
    ...corsHeaders,
    "Access-Control-Allow-Origin": LIVE_BOOKING_ORIGIN,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
  };
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
  const fail = (status: number, reason?: string) => json({ ok: false, reason }, status);
  if (req.method === "OPTIONS") return new Response(null, { status: browserRequest ? 204 : 403, headers });
  if (req.method !== "POST") return fail(405);
  if (origin && !browserRequest) return fail(403);
  try {
    const raw = await req.text();
    if (raw.length > 6500) return fail(413);
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object") return fail(400);

    if (body.action === "dispatch") {
      if (origin || !(await verifyAndroidNotice(secret, body, req.headers.get("x-onix-dispatch") || ""))) return fail(401);
      if (!vapid) return fail(503);
      const { data, error } = await db.rpc("claim_onix_android_booking_notice", { event_id: body.id });
      if (error) return fail(503);
      if (!data?.length) return json({ ok: true });
      const outcome = await send(data[0], "booking", body.id);
      return outcome === "unavailable" ? fail(502) : json({ ok: true });
    }

    if (!browserRequest || !(await validAdminToken(body.token, secret))) return fail(401);
    if (!/Android/i.test(req.headers.get("user-agent") || "")) return fail(403);
    if (!vapid) return fail(503);
    if (body.action === "config") {
      const { data, error } = await readEnrollment();
      if (error) return fail(503);
      const sub = normalizeSubscription(body.subscription);
      return json({ ok: true, publicKey: vapid.publicKey, active: Boolean(data && sub && data.endpoint === sub.endpoint) });
    }
    const sub = normalizeSubscription(body.subscription);
    if (!sub) return fail(400);
    if (body.action === "subscribe") {
      const { error } = await db.from(table).upsert({
        slot: 1, endpoint: sub.endpoint, ...sub.keys, enrolled_at: new Date().toISOString(),
      }, { onConflict: "slot", defaultToNull: false });
      return error ? fail(503) : json({ ok: true });
    }
    if (body.action === "unsubscribe") {
      await removeEnrollment(sub.endpoint);
      return json({ ok: true });
    }
    if (body.action === "test") {
      const { data, error } = await readEnrollment();
      if (error) return fail(503);
      if (!data || data.endpoint !== sub.endpoint) return fail(410, "subscription_expired");
      const outcome = await send(data, "test", "test");
      if (outcome === "expired") return fail(410, "subscription_expired");
      return outcome === "accepted" ? json({ ok: true }) : fail(502, "send_failed");
    }
    return fail(400);
  } catch {
    return fail(500);
  }
});
