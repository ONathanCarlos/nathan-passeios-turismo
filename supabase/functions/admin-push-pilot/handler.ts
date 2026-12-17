const enc = new TextEncoder();
const PREVIEW = "https://id-preview--e52cb92f-bc76-4ce1-935e-5b4a0c257527.lovable.app";

type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
type Config = { publicKey: string; privateKey: string; subject: string };
type Dependencies = {
  adminSigningSecret: string;
  pushConfig: string;
  send: (subscription: Subscription, config: Config) => Promise<unknown>;
};


export async function validAdminToken(token: unknown, secret: string) {
  if (typeof token !== "string" || !secret || !/^[\w-]{1,1024}\.[\w-]{43}$/.test(token)) return false;
  const [payload, mac] = token.split(".");
  try {
    const decode = (value: string) => atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const key = await crypto.subtle.importKey("raw", enc.encode("admin-auth:" + secret), {
      name: "HMAC", hash: "SHA-256",
    }, false, ["verify"]);
    if (!(await crypto.subtle.verify("HMAC", key, Uint8Array.from(decode(mac), ch => ch.charCodeAt(0)), enc.encode(payload)))) return false;
    const { exp } = JSON.parse(decode(payload));
    return typeof exp === "number" && Number.isFinite(exp) && exp > Date.now();
  } catch { return false; }
}

export function normalizeSubscription(input: unknown): Subscription | null {
  const sub = input as Partial<Subscription> | null;
  if (typeof sub?.endpoint !== "string" || sub.endpoint.length > 2048 ||
    !/^https:\/\/fcm\.googleapis\.com\/fcm\/send\/[\w.:~-]+$/.test(sub.endpoint) ||
    typeof sub?.keys?.p256dh !== "string" || !/^B[\w-]{86}$/.test(sub.keys.p256dh) ||
    typeof sub?.keys?.auth !== "string" || !/^[\w-]{22}$/.test(sub.keys.auth)) return null;
  return { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
}

function getConfig(raw: string): Config | null {
  try {
    const x = JSON.parse(raw);
    if (typeof x.publicKey !== "string" || !/^B[\w-]{86}$/.test(x.publicKey) ||
      typeof x.privateKey !== "string" || !/^[\w-]{43}$/.test(x.privateKey) ||
      x.subject !== "https://onixturismobuzios.com.br") return null;
    return { publicKey: x.publicKey, privateKey: x.privateKey, subject: x.subject };
  } catch { return null; }
}

export const createPilotHandler = (deps: Dependencies) => async (req: Request) => {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  if (req.headers.get("origin") !== PREVIEW) return new Response(null, { status: 403, headers });
  const cors = {
    ...headers,
    "Access-Control-Allow-Origin": PREVIEW,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
  if (req.method !== "POST") return json({ ok: false }, 405);
  try {
    const body = await req.text();
    if (body.length > 6000) return json({ ok: false }, 413);
    const { action, token, subscription } = JSON.parse(body);
    if (!(await validAdminToken(token, deps.adminSigningSecret))) return json({ ok: false }, 401);
    const config = getConfig(deps.pushConfig);
    if (!config) return json({ ok: false, reason: "not_configured" }, 503);
    if (action === "config") return json({ ok: true, publicKey: config.publicKey });
    if (action !== "test") return json({ ok: false }, 400);
    const sub = normalizeSubscription(subscription);
    if (!sub) return json({ ok: false }, 400);
    try {
      await deps.send(sub, config);
      return json({ ok: true });
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode;
      return status === 404 || status === 410
        ? json({ ok: false, reason: "subscription_expired" }, 410)
        : json({ ok: false, reason: "send_failed" }, 502);
    }
  } catch { return json({ ok: false }, 400); }
};
