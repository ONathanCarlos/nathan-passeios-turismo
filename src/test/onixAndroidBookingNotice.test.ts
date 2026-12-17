import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { runInNewContext } from "node:vm";
import { describe, it, expect, vi } from "vitest";
import { notifyAndroidAfterSave, signAndroidNotice, verifyAndroidNotice } from "../../supabase/functions/_shared/androidBookingNotice";
import { findNoticeFirstName, safeFirstName } from "../../supabase/functions/_shared/androidBookingFirstName";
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
    const bookingId = randomUUID();
    await notifyAndroidAfterSave("https://example.com", secret, bookingId, call);
    expect(call).toHaveBeenCalledTimes(1);
    const [url, init] = call.mock.calls[0];
    expect(String(url)).toBe("https://example.com/functions/v1/admin-push-android");
    const body = JSON.parse(init!.body as string);
    expect(Object.keys(body).sort()).toEqual(["action", "at", "bookingId", "id"]);
    expect(body.action).toBe("dispatch");
    expect(body.bookingId).toBe(bookingId);
    const signature = new Headers(init!.headers).get("x-onix-dispatch")!;
    expect(await verifyAndroidNotice(secret, body, signature)).toBe(true);
    expect(await verifyAndroidNotice(secret, { ...body, bookingId: randomUUID() }, signature)).toBe(false);
  });

  it("does not read a name without opt-in and displays only the first safe name", async () => {
    const read = vi.fn().mockResolvedValue("  Ágata Sobrenome ");
    expect(await findNoticeFirstName(false, read)).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
    expect(await findNoticeFirstName(true, read)).toBe("Ágata");
    expect(safeFirstName("João-Pedro de Souza")).toBe("João-Pedro");
    expect(safeFirstName("123 Maria")).toBeUndefined();
    expect(safeFirstName("Ana<xml>")).toBeUndefined();
    expect(safeFirstName("a".repeat(29))).toBeUndefined();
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
    push({ kind: "booking", id: id2, clientFirstName: "Ágata" });
    push({ kind: "test", clientFirstName: "Ana" });
    expect(showNotification.mock.calls.map(([, options]) => options.tag)).toEqual([
      "onix-reserva-" + id1, "onix-reserva-" + id2, "onix-reserva-teste",
    ]);
    expect(showNotification.mock.calls[0][0]).toBe("Nova pré-reserva");
    expect(showNotification.mock.calls[0][1]).toMatchObject({
      body: "Toque para abrir o ADM e ver os detalhes.", silent: false, icon: "/onyx-favicon.png",
    });
    expect(showNotification.mock.calls[1][1].body).toContain("Cliente: Ágata.");
    expect(showNotification.mock.calls[2][0]).toContain("Teste:");
    expect(showNotification.mock.calls[2][1].body).toContain("Ana (exemplo)");
    push({ kind: "booking", id: id2, clientFirstName: "Ana Sobrenome" });
    expect(showNotification.mock.calls[3][1].body).not.toContain("Sobrenome");
  });
});
