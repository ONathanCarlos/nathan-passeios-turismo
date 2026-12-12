import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { buildBookingReceipt } from "../_shared/booking-receipt.ts";
import { bookingEmailEnabled, bookingPushConfig, normalizeBookingEmail, normalizeChromePushEndpoint, notificationWorkerReady } from "../_shared/bookingNotificationConfig.ts";

type Job = {
  id: string; reservation_id: string; kind: "push" | "receipt" | "confirmation";
  target_key: string; attempts: number; created_at: string;
};
type Result = "sent" | "skipped" | "retry" | "failed";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const response = (status: number, data: object) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const encoder = new TextEncoder();
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))),
  n => n.toString(16).padStart(2, "0")).join("");
const secretsMatch = (supplied: string, expected: string) => {
  let mismatch = supplied.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) mismatch |= (supplied.charCodeAt(i) || 0) ^ expected.charCodeAt(i);
  return mismatch === 0;
};

async function sendPush(job: Job): Promise<Result> {
  const vapid = bookingPushConfig();
  if (!vapid) return "skipped";
  const { data, error } = await db.from("booking_push_subscriptions")
    .select("id,endpoint,p256dh,auth").eq("id", job.target_key).maybeSingle();
  if (error) return "retry";
  const endpoint = normalizeChromePushEndpoint(data?.endpoint);
  if (!data || !endpoint) return "skipped";
  try {
    await webpush.sendNotification({ endpoint, keys: { p256dh: data.p256dh, auth: data.auth } },
      JSON.stringify({ kind: "booking_received", id: job.reservation_id }), {
        TTL: 1800, urgency: "normal", timeout: 8000,
        vapidDetails: { publicKey: vapid.publicKey, privateKey: vapid.privateKey, subject: vapid.subject },
      });
    return "sent";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await db.from("booking_push_subscriptions").delete().eq("id", data.id);
      return "skipped";
    }
    return status && status < 500 && status !== 429 ? "failed" : "retry";
  }
}

async function readVoucherUrl(issue: { id: string; mensagem_ciphertext: string; mensagem_iv: string }): Promise<string | null> {
  const seed = await crypto.subtle.digest("SHA-256", encoder.encode(
    `onix-voucher-message-v1:${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""}`,
  ));
  const key = await crypto.subtle.importKey("raw", seed, "AES-GCM", false, ["decrypt"]);
  const text = new TextDecoder().decode(await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(issue.mensagem_iv) }, key, fromBase64(issue.mensagem_ciphertext),
  ));
  const links = [...text.matchAll(/https:\/\/onixturismobuzios\.com\.br\/v#([A-Za-z0-9_-]{43}|[a-f0-9]{64})(?![A-Za-z0-9_-])/g)];
  for (const match of links.slice(-3).reverse()) {
    const { data, error } = await db.from("reserva_voucher_acessos").select("id")
      .eq("emissao_id", issue.id).eq("token_hash", await sha256(match[1])).is("revogado_em", null).maybeSingle();
    if (error) throw new Error("voucher_check_failed");
    if (data) return match[0];
  }
  return null;
}

async function sendEmail(job: Job): Promise<Result> {
  if (!bookingEmailEnabled()) return "skipped";
  const { data: reservation, error: reservationError } = await db.from("reservas")
    .select("email,destino,data_viagem,passageiros,valor_com_desconto,valor_original,confirmed_at,status")
    .eq("id", job.reservation_id).maybeSingle();
  if (reservationError) return "retry";
  const to = normalizeBookingEmail(reservation?.email);
  if (!to || !reservation) return "skipped";
  if (job.kind === "confirmation" && (!reservation.confirmed_at || reservation.status !== "concluida")) return "skipped";
  if (job.kind === "confirmation") {
    const { data: receiptJob, error: receiptError } = await db.from("booking_delivery_jobs").select("state")
      .eq("reservation_id", job.reservation_id).eq("kind", "receipt").eq("target_key", job.target_key).maybeSingle();
    if (receiptError || receiptJob?.state === "queued" || receiptJob?.state === "working") return "retry";
  }
  const { data: issue, error: issueError } = await db.from("reserva_voucher_emissoes")
    .select("id,codigo_reserva,idioma,total_pessoas,mensagem_ciphertext,mensagem_iv")
    .eq("reserva_id", job.reservation_id).eq("status", "issued").maybeSingle();
  if (issueError) return "retry";
  if (!issue?.mensagem_ciphertext || !issue.mensagem_iv) return "retry";
  const voucherUrl = await readVoucherUrl(issue);
  if (!voucherUrl) return "retry";
  const { data: items, error: itemError } = await db.from("reserva_passeios")
    .select("nome_snapshot,horario_snapshot").eq("emissao_id", issue.id).order("ordem");
  if (itemError) return "retry";
  const receipt = await buildBookingReceipt({
    reference: issue.codigo_reserva,
    destination: (items ?? []).map(x => x.nome_snapshot).join(" + ") || reservation.destino,
    date: reservation.data_viagem,
    schedule: [...new Set((items ?? []).map(x => x.horario_snapshot))].join(" / "),
    passengers: issue.total_pessoas ?? reservation.passageiros,
    total: reservation.valor_com_desconto ?? reservation.valor_original,
    voucherUrl,
    locale: issue.idioma,
    confirmed: job.kind === "confirmation",
  });
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `onix-booking-${job.id}`,
    },
    body: JSON.stringify({
      from: Deno.env.get("BOOKING_EMAIL_FROM"), to: [to],
      subject: receipt.subject, text: receipt.text, html: receipt.html,
      attachments: [{ filename: receipt.filename, content: receipt.imageBase64, content_id: receipt.contentId }],
    }),
  });
  if (response.ok) return "sent";
  return response.status === 429 || response.status >= 500 ? "retry" : "failed";
}

async function processJob(job: Job) {
  const maxAge = job.kind === "push" ? 45 * 60000 : 12 * 60 * 60000;
  let result: Result = "skipped";
  const createdAt = Date.parse(job.created_at);
  const startAt = Date.parse(Deno.env.get("BOOKING_DELIVERIES_START_AT") ?? "");
  if (createdAt >= startAt && Date.now() - createdAt <= maxAge && job.attempts <= 5) {
    try {
      result = await (job.kind === "push" ? sendPush(job) : sendEmail(job));
    } catch { result = "retry"; }
  }
  const retry = result === "retry" && job.attempts < 5;
  const state = retry ? "queued" : result === "retry" ? "failed" : result;
  const now = Date.now();
  const { error } = await db.from("booking_delivery_jobs").update({
    state,
    run_after: new Date(now + Math.min(60, 2 ** job.attempts) * 60000).toISOString(),
    finished_at: retry ? null : new Date(now).toISOString(),
  }).eq("id", job.id).eq("state", "working").eq("attempts", job.attempts);
  if (error) console.error("booking_delivery_state_failed", { code: error.code });
  return error ? "unknown" : state;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return response(405, { ok: false });
  const secret = Deno.env.get("BOOKING_DELIVERY_SECRET") ?? "";
  if (!notificationWorkerReady() || !secretsMatch(req.headers.get("x-booking-worker-secret") ?? "", secret)) {
    return response(403, { ok: false });
  }
  const { data, error } = await db.rpc("claim_booking_deliveries", { p_limit: 8 });
  if (error) return response(503, { ok: false });
  const states: string[] = [];
  for (const job of (data ?? []) as Job[]) states.push(await processJob(job));
  const counts = states.reduce<Record<string, number>>((acc, state) => ({ ...acc, [state]: (acc[state] ?? 0) + 1 }), {});
  return response(200, { ok: true, counts });
});
