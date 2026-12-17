import { createECDH, hkdfSync } from "node:crypto";
import { Buffer } from "node:buffer";

// Isolated pilot only: avoid a manual credential setup. Derive an independent P-256
// signing key from the already provisioned server secret, never from the admin password.
export function pilotKey(serverSecret: string, context: "pilot" | "android-live" = "pilot") {
  if (serverSecret.length < 32) return "";
  for (let i = 0; i < 4; i++) {
    const seed = Buffer.from(hkdfSync("sha256", serverSecret,
      "onix:preview:e52cb92f-bc76-4ce1-935e-5b4a0c257527", "webpush-" + context + ":p256:v1:" + i, 32));
    try {
      const key = createECDH("prime256v1");
      key.setPrivateKey(seed);
      return JSON.stringify({
        publicKey: key.getPublicKey().toString("base64url"),
        privateKey: seed.toString("base64url"),
        subject: "https://onixturismobuzios.com.br",
      });
    } catch { /* Reject invalid curve scalars and derive the next candidate. */ }
  }
  return "";
}
