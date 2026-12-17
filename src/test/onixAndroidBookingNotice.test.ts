import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { runInNewContext } from "node:vm";
import { describe, it, expect, vi } from "vitest";
import { notifyAndroidAfterSave, signAndroidNotice, verifyAndroidNotice } from "../../supabase/functions/_shared/androidBookingNotice";
import { pilotKey } from "../../supabase/functions/admin-push-pilot/key";

const secret = "synthetic".repeat(8);
describe("Android booking alerts", () => {
  it("takes a purpose-specific VAPID key distinct from the preview", () => {
    expect(pilotKey(secret, "android-live")).not.toBe(pilotKey(secret));
    expect(pilotKey(secret, "android-live")).toBe(pilotKey(secret, "android-live"));
  });

  it("verifies only the exact signed event within the freshness window", async () => {
    const event = { id: randomUUID(), at: Date.now() };
    const mac = await signAndroidNotice(secret, event);
    expect(await verifyAndroidNotice(secret, event, mac)).toBe(true);
    expect(await verifyAndroidNotice(secret, { ...event, id: randomUUID() }, mac)).toBe(false);
    expect(await verifyAndroidNotice(secret, event, mac, event.at + 46_000)).toBe(false);
    expect(await verifyAndroidNotice(secret, { ...event, id: "not-an-id" }, mac)).toBe(false);
  });

  it("sends an authenticated internal event without customer or reservation details", async () => {
    const call = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}"));
    await notifyAndroidAfterSave("https://example.com", secret, call);
    expect(call).toHaveBeenCalledTimes(1);
    const [url, init] = call.mock.calls[0];
    expect(String(url)).toBe("https://example.com/functions/v1/admin-push-android");
    const body = JSON.parse(init!.body as string);
    expect(Object.keys(body).sort()).toEqual(["action", "at", "id"]);
    expect(body.action).toBe("dispatch");
    expect(await verifyAndroidNotice(secret, body, new Headers(init!.headers).get("x-onix-dispatch")!)).toBe(true);
  });

  it("creates separate booking notices and a clearly labeled test, never displaying supplied text", () => {
    const handlers = new Map<string, (event: { data: { json: () => unknown }; waitUntil: () => void }) => void>();
    const showNotification = vi.fn().mockResolvedValue(undefined);
    runInNewContext(readFileSync("public/onix-android-booking-sw.js", "utf8"), {
      self: { registration: { showNotification }, addEventListener: handlers.set.bind(handlers) },
    });
    const push = (payload: unknown) => handlers.get("push")!({ data: { json: () => payload }, waitUntil: vi.fn() });
    push({ kind: "wrong", body: "private text" });
    expect(showNotification).not.toHaveBeenCalled();
    const id1 = randomUUID(), id2 = randomUUID();
    push({ kind: "booking", id: id1, body: "private text" });
    push({ kind: "booking", id: id2 });
    push({ kind: "test" });
    expect(showNotification.mock.calls.map(([, options]) => options.tag)).toEqual([
      "onix-reserva-" + id1, "onix-reserva-" + id2, "onix-reserva-teste",
    ]);
    expect(showNotification.mock.calls[0][1]).toMatchObject({
      body: "Nova pré-reserva recebida. Consulte a aba Reservas no CMS.", silent: false,
    });
    expect(showNotification.mock.calls[2][1].body).toContain("Teste:");
  });
});
