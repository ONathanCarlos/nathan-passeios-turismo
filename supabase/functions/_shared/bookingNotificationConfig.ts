const env = (key: string) => Deno.env.get(key)?.trim() ?? "";

export const notificationWorkerReady = () =>
  env("BOOKING_DELIVERIES_ENABLED") === "true" && env("BOOKING_DELIVERY_SECRET").length >= 32
  && Number.isFinite(Date.parse(env("BOOKING_DELIVERIES_START_AT")));

export const bookingEmailEnabled = () =>
  notificationWorkerReady() && env("BOOKING_EMAIL_ENABLED") === "true" && Boolean(env("RESEND_API_KEY") && env("BOOKING_EMAIL_FROM"));

export const bookingPushConfig = () => {
  if (!notificationWorkerReady() || env("BOOKING_PUSH_ENABLED") !== "true") return null;
  const publicKey = env("BOOKING_VAPID_PUBLIC_KEY");
  const privateKey = env("BOOKING_VAPID_PRIVATE_KEY");
  const subject = env("BOOKING_VAPID_SUBJECT");
  if (!/^[A-Za-z0-9_-]{87}$/.test(publicKey) || !/^[A-Za-z0-9_-]{43}$/.test(privateKey)
    || !/^mailto:[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(subject)) return null;
  return { publicKey, privateKey, subject };
};

export const normalizeBookingEmail = (input: unknown): string | null => {
  if (typeof input !== "string") return null;
  const value = input.trim().toLowerCase();
  return value.length <= 200 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(value) ? value : null;
};

// This site enrolls Chrome only. Do not turn the push sender into a general URL fetcher.
export const normalizeChromePushEndpoint = (input: unknown): string | null => {
  if (typeof input !== "string" || input.length > 2048) return null;
  try {
    const url = new URL(input);
    return url.origin === "https://fcm.googleapis.com" && !url.username && !url.password
      && !url.hash && !url.search && /^\/fcm\/send\/[A-Za-z0-9_:.~-]+$/.test(url.pathname)
      ? url.href : null;
  } catch { return null; }
};
