import { supabase } from "@/integrations/supabase/client";
import { getAdminToken } from "@/lib/adminAuth";

export const BOOKING_PUSH_SCRIPT = "/booking-notifications-sw.js";
export const BOOKING_PUSH_SCOPE = "/admin";

type Action = "notification_push_config" | "notification_push_subscribe" | "notification_push_unsubscribe";

const callPushAdmin = async (action: Action, data: Record<string, unknown> = {}) => {
  const token = getAdminToken();
  if (!token) throw new Error("admin_required");
  const result = await supabase.functions.invoke("admin-data", { body: { action, token, ...data } });
  if (result.error || result.data?.ok !== true) throw new Error("push_admin_unavailable");
  return result.data as { ok: true; publicKey?: string };
};

export const getBookingPushConfig = () => callPushAdmin("notification_push_config");
export const saveBookingPushSubscription = (subscription: PushSubscription) =>
  callPushAdmin("notification_push_subscribe", { subscription: subscription.toJSON() });
export const deleteBookingPushSubscription = (endpoint: string) =>
  callPushAdmin("notification_push_unsubscribe", { endpoint });

export const browserSupportsBookingPush = () =>
  typeof window !== "undefined" && window.isSecureContext &&
  "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;

export function bookingPushApplicationKey(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]{87}$/.test(value)) throw new Error("invalid_vapid_key");
  const bytes = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/") + "="), (c) => c.charCodeAt(0));
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error("invalid_vapid_key");
  return bytes;
}

export const findBookingPushRegistration = async () => {
  const scope = new URL(BOOKING_PUSH_SCOPE, window.location.origin).href;
  const script = new URL(BOOKING_PUSH_SCRIPT, window.location.origin).href;
  const registration = await navigator.serviceWorker.getRegistration(scope);
  if (registration?.scope !== scope) return undefined;
  if (registration.active?.scriptURL === script || registration.waiting?.scriptURL === script || registration.installing?.scriptURL === script) {
    return registration;
  }
  return undefined;
};

export const ensureBookingPushWorker = async () => {
  const registration = (await findBookingPushRegistration()) ||
    await navigator.serviceWorker.register(BOOKING_PUSH_SCRIPT, { scope: BOOKING_PUSH_SCOPE });
  if (registration.active) return registration;
  const worker = registration.installing || registration.waiting;
  if (!worker) throw new Error("push_worker_missing");
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error("push_worker_timeout")), 8000);
    const finish = (error?: Error) => {
      window.clearTimeout(timeout);
      worker.removeEventListener("statechange", check);
      if (error) reject(error);
      else resolve();
    };
    const check = () => {
      if (worker.state === "activated") finish();
      if (worker.state === "redundant") finish(new Error("push_worker_redundant"));
    };
    worker.addEventListener("statechange", check);
    check();
  });
  return registration;
};
