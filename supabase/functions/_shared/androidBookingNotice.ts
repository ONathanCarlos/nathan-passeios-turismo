export const LIVE_BOOKING_ORIGIN = "https://onixturismobuzios.com.br";
const enc = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const BOOKING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type EventToken = { id: string; at: number; bookingId?: string };

const signingKey = (secret: string) =>
  crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const input = (event: EventToken) => enc.encode(`onix:android-booking-notice:v1:${event.id}:${event.at}${event.bookingId === undefined ? "" : ":" + event.bookingId}`);

export async function signAndroidNotice(secret: string, event: EventToken) {
  const bytes = await crypto.subtle.sign("HMAC", await signingKey(secret), input(event));
  return Array.from(new Uint8Array(bytes), v => v.toString(16).padStart(2, "0")).join("");
}
export async function verifyAndroidNotice(secret: string, event: EventToken, sig: string, now = Date.now()) {
  if (secret.length < 32 || typeof event.id !== "string" || !UUID.test(event.id) || !Number.isSafeInteger(event.at) ||
      Math.abs(now - event.at) > 45_000 || !/^[0-9a-f]{64}$/.test(sig) ||
      (event.bookingId !== undefined && (typeof event.bookingId !== "string" || !BOOKING_ID.test(event.bookingId)))) return false;
  const bytes = Uint8Array.from(sig.match(/../g)!, v => parseInt(v, 16));
  return crypto.subtle.verify("HMAC", await signingKey(secret), bytes, input(event));
}

// Call only after a new reservation is saved. Only its ID goes to the signed internal endpoint.
export async function notifyAndroidAfterSave(url: string, secret: string, bookingId: string, fetcher = fetch) {
  if (!url || secret.length < 32) return;
  const event = { id: crypto.randomUUID(), at: Date.now(), bookingId };
  const sig = await signAndroidNotice(secret, event);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetcher(new URL("/functions/v1/admin-push-android", url), {
      method: "POST",
      headers: { "content-type": "application/json", "x-onix-dispatch": sig },
      body: JSON.stringify({ action: "dispatch", ...event }),
      signal: controller.signal,
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error("android_booking_notice_not_accepted");
  } finally {
    clearTimeout(timeout);
  }
}
