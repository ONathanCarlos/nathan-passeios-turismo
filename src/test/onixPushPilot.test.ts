import { readFileSync } from "node:fs";
import { createHmac, createECDH, randomBytes } from "node:crypto";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { createPilotHandler } from "../../supabase/functions/admin-push-pilot/handler";
import { pilotKey } from "../../supabase/functions/admin-push-pilot/key";

const origin = "https://id-preview--e52cb92f-bc76-4ce1-935e-5b4a0c257527.lovable.app";
const key = createECDH("prime256v1");
key.generateKeys();
const config = JSON.stringify({
  publicKey: key.getPublicKey().toString("base64url"),
  privateKey: Buffer.concat([Buffer.alloc(32 - key.getPrivateKey().length), key.getPrivateKey()]).toString("base64url"),
  subject: "https://onixturismobuzios.com.br",
});
const secret = "test_only";
const token = (exp = Date.now() + 30_000, signingSecret = secret) => {
  const encoded = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  return encoded + "." + createHmac("sha256", "admin-auth:" + signingSecret).update(encoded).digest("base64url");
};
const setup = (pushConfig = config) => {
  const send = vi.fn().mockResolvedValue(undefined);
  const handler = createPilotHandler({ adminSigningSecret: secret, pushConfig, send });
  const call = (body: object, site = origin) => handler(new Request("http://localhost/functions/v1/admin-push-pilot", {
    method: "POST", headers: { origin: site }, body: JSON.stringify(body),
  }));
  return { call, send };
};
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/test-only",
  keys: { p256dh: key.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") },
};

describe("isolated push pilot", () => {
  it("returns only the public key to an authenticated preview", async () => {
    const { call, send } = setup();
    const response = await call({ action: "config", token: token() });
    expect(response.headers.get("access-control-allow-origin")).toBe(origin);
    expect(await response.json()).toEqual({ ok: true, publicKey: JSON.parse(config).publicKey });
    expect(send).not.toHaveBeenCalled();
  });

  it("blocks public-site requests, expired sessions and invalid signatures", async () => {
    const { call, send } = setup();
    const body = { action: "test", token: token(), subscription };
    expect((await call(body, "https://onixturismobuzios.com.br")).status).toBe(403);
    expect((await call({ ...body, token: token(Date.now() - 1000) })).status).toBe(401);
    expect((await call({ ...body, token: token(Date.now() + 30_000, "wrong") })).status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });

  it("accepts only Chrome push subscriptions and uses a fixed server-side send", async () => {
    const { call, send } = setup();
    const body = { action: "test", token: token(), subscription };
    expect((await call({ ...body, subscription: { ...subscription, endpoint: "https://example.com/fcm/send/test" } })).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
    expect(await (await call(body)).json()).toEqual({ ok: true });
    expect(send).toHaveBeenCalledExactlyOnceWith(subscription, JSON.parse(config));
    send.mockRejectedValueOnce({ statusCode: 410 });
    expect((await call(body)).status).toBe(410);
  });

  it("derives an isolated stable P-256 key only from the server secret", () => {
    const s = "a".repeat(48);
    const first = pilotKey(s);
    expect(first).toBe(pilotKey(s));
    expect(first).not.toBe(pilotKey("b".repeat(48)));
    expect(pilotKey("short")).toBe("");
    const derived = JSON.parse(first);
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(Buffer.from(derived.privateKey, "base64url"));
    expect(pair.getPublicKey().toString("base64url")).toBe(derived.publicKey);
  });

  it("fails closed when the server secret has not been set", async () => {
    const { call, send } = setup("");
    expect((await call({ action: "test", token: token(), subscription })).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });

  it("shows only a fixed test notice and routes its click back to ADM", async () => {
    const handlers = new Map<string, (event: any) => void>();
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const openWindow = vi.fn().mockResolvedValue(undefined);
    runInNewContext(readFileSync("public/onix-push-pilot-sw.js", "utf8"), {
      URL,
      self: {
        location: { origin }, registration: { showNotification },
        clients: { matchAll: vi.fn().mockResolvedValue([]), openWindow },
        addEventListener: handlers.set.bind(handlers),
      },
    });
    const waitUntil = vi.fn();
    handlers.get("push")!({ data: { json: () => ({ kind: "other" }) }, waitUntil });
    expect(showNotification).not.toHaveBeenCalled();
    handlers.get("push")!({ data: { json: () => ({ kind: "onix-push-pilot", body: "private data" }) }, waitUntil });
    expect(showNotification).toHaveBeenCalledWith("Ônix Turismo Búzios", expect.objectContaining({
      body: "Teste: nova pré-reserva recebida. Nenhuma reserva real foi criada.",
    }));
    const close = vi.fn();
    handlers.get("notificationclick")!({ notification: { close }, waitUntil });
    await waitUntil.mock.calls.at(-1)![0];
    expect(close).toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith(origin + "/admin");
  });
});
