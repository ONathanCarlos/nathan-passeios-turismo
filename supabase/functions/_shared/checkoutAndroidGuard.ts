const LIVE_PROJECT_REF = "tznharvftwgjpkqmxleb";
const ref = "[a-z0-9]{20}";

export function isIsolatedAndroidBackend(backend: string, declared: string) {
  if (!backend || !declared || !new RegExp("^https://" + ref + "\\.supabase\\.co/?$").test(backend)
      || !new RegExp("^https://" + ref + "\\.supabase\\.co$").test(declared)) return false;
  const db = new URL(backend);
  return db.origin === declared && db.hostname !== LIVE_PROJECT_REF + ".supabase.co";
}

const enc = new TextEncoder();
const sha256 = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)));
const asHex = (bytes: Uint8Array) => Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");

export async function matchesCheckoutPushEndpoint(endpoint: string, expectedFingerprint: string) {
  if (!/^[a-f0-9]{64}$/.test(expectedFingerprint)) return false;
  return asHex(await sha256(endpoint)) === expectedFingerprint;
}

export async function verifyCheckoutPushSweep(authorization: string, secret: string) {
  if (secret.length < 32 || secret.length > 200 || authorization.length > 207 || !authorization.startsWith("Bearer ")) return false;
  const offered = authorization.slice(7);
  if (offered.length < 32) return false;
  const [want, actual] = await Promise.all([sha256(secret), sha256(offered)]);
  let mismatch = 0;
  for (let i=0; i<want.length; i++) mismatch |= want[i] ^ actual[i];
  return mismatch === 0;
}

// RFC 8030 topic (32 Base64URL characters) collapses provider retries for the same event.
// SHA-256 avoids cross-order collisions introduced by truncating the order's UUID.
export async function checkoutPushTopic(stableEventId: string) {
  const bytes = (await sha256(stableEventId)).slice(0,24);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}
