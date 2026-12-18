import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { normalizeSubscription } from "../_shared/adminPushAuth.ts";
import { dispatchTestPaidJob, hasSafeTestProject } from "../_shared/onixTestPaidDelivery.mjs";

const LIVE_PROJECT_REF = "tznharvftwgjpkqmxleb";
const env = (name: string) => Deno.env.get(name)?.trim() ?? "";
const envEnabled = (name: string) => env(name) === "1";
const url = env("SUPABASE_URL");
const dbSecret = env("SUPABASE_SERVICE_ROLE_KEY");
const secret = env("ONIX_TEST_PAID_DELIVERY_SECRET");

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const enc = new TextEncoder();
const hash = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)));
const fingerprint = async (value: string) =>
  Array.from(await hash(value), (n) => n.toString(16).padStart(2, "0")).join("");
const authorized = async (value: string) => {
  if (secret.length < 32 || value.length < 32 || value.length > 200) return false;
  const [provided, expected] = await Promise.all([hash(value), hash(secret)]);
  let different = 0;
  for (let i = 0; i < expected.length; i++) different |= provided[i] ^ expected[i];
  return different === 0;
};

type Job = {
  id: string; checkout_id: string; channel: "admin_push" | "customer_email"; state: string;
  email: string | null; day: string; seats: number; method: "pix" | "credit"; amount_cents: number;
};
type AndroidPayload = { kind: "paid_test"; id: string };
type Mail = { idempotencyKey: string; payload: Record<string, unknown> };

Deno.serve(async (req) => {
  if (req.method !== "POST" || req.headers.has("origin")) return reply(405, { ok: false });
  if (!envEnabled("ONIX_TEST_PAID_DELIVERY_ENABLED") ||
      !hasSafeTestProject(url, env("ONIX_TEST_PAID_PROJECT_REF"), LIVE_PROJECT_REF) || !dbSecret) {
    return reply(503, { ok: false, reason: "staging_delivery_disabled" });
  }
  if (!(await authorized(req.headers.get("x-onix-test-delivery-secret") ?? ""))) return reply(401, { ok: false });

  const apiKey = env("ONIX_TEST_RESEND_API_KEY");
  const from = env("ONIX_TEST_RESEND_FROM");
  const testRecipient = env("ONIX_TEST_RESEND_TO");
  const email = envEnabled("ONIX_TEST_PAID_EMAIL_ENABLED") && apiKey && from && testRecipient
    ? { from, testRecipient } : undefined;
  const subject = env("ONIX_TEST_PUSH_VAPID_SUBJECT");
  const publicKey = env("ONIX_TEST_PUSH_VAPID_PUBLIC_KEY");
  const privateKey = env("ONIX_TEST_PUSH_VAPID_PRIVATE_KEY");
  const testFingerprint = env("ONIX_TEST_PAID_PUSH_ENDPOINT_SHA256").toLowerCase();
  const push = envEnabled("ONIX_TEST_PAID_PUSH_ENABLED") && /^[0-9a-f]{64}$/.test(testFingerprint) &&
      /^mailto:[^@\s]+@[^@\s]+$/.test(subject) && /^B[A-Za-z0-9_-]{86}$/.test(publicKey) &&
      /^[A-Za-z0-9_-]{43}$/.test(privateKey)
    ? { testFingerprint, vapidDetails: { subject, publicKey, privateKey } } : undefined;
  const channels = [email && "customer_email", push && "admin_push"].filter(Boolean);
  if (!channels.length) return reply(200, { ok: true, processed: 0, reason: "no_channel_configured" });

  const db = createClient(url, dbSecret, { auth: { persistSession: false, autoRefreshToken: false } });
  const lease = crypto.randomUUID();
  const jobs = await db.rpc("onix_test_claim_paid_deliveries", {
    p_channels: channels, p_limit: 8, p_lease_token: lease,
  });
  if (jobs.error || !Array.isArray(jobs.data)) return reply(503, { ok: false, reason: "claim_unavailable" });

  const transport = {
    async email(message: Mail) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: {
          "Authorization": "Bearer " + apiKey,
          "Content-Type": "application/json",
          "Idempotency-Key": message.idempotencyKey,
        },
        body: JSON.stringify(message.payload), redirect: "error", signal: AbortSignal.timeout(7500),
      });
      await response.body?.cancel();
      return response.status;
    },
    async enrollment() {
      // Explicitly fingerprint the staging subscription; never reuse a copied live row by accident.
      const result = await db.from("onix_android_booking_push").select("endpoint,p256dh,auth").eq("slot", 1).maybeSingle();
      if (result.error) throw new Error("enrollment_unavailable");
      const r = result.data;
      const subscription = normalizeSubscription(r && { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } });
      return subscription ? { subscription, fingerprint: await fingerprint(subscription.endpoint) } : null;
    },
    async push(subscription: NonNullable<ReturnType<typeof normalizeSubscription>>, data: AndroidPayload) {
      if (!push) return 503;
      try {
        const response = await webpush.sendNotification(subscription, JSON.stringify(data), {
          vapidDetails: push.vapidDetails, urgency: "high", TTL: 180, timeout: 6500,
          topic: "test-" + data.id.replace(/-/g, "").slice(0, 27),
        });
        return response.statusCode;
      } catch (error) {
        const statusCode = (error as { statusCode?: unknown })?.statusCode;
        return typeof statusCode === "number" ? statusCode : 0;
      }
    },
  };

  const results = await Promise.all((jobs.data as Job[]).map(async (job) => {
    const result = await dispatchTestPaidJob(job, { email, push }, transport);
    const final = await db.rpc("onix_test_finish_paid_delivery", {
      p_job: job.id, p_lease_token: lease, p_result: result,
    });
    return final.data === true ? result : "not_recorded";
  }));

  const counts = Object.fromEntries(["accepted", "blocked", "retry", "failed", "not_recorded"].map((outcome) => [
    outcome, results.filter((value) => value === outcome).length,
  ]));
  return reply(counts.not_recorded ? 503 : 200, { ok: !counts.not_recorded, processed: results.length, counts });
});
