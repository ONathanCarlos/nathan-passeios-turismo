const enc = new TextEncoder();
export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };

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

