import { buildGoogleReviewMessage, googleReviewLanguage } from "@/lib/googleReviewMessage";

export const CABIN_ADDRESS = "Praça Santos Dumont, Cabine 03, Armação dos Búzios - RJ";
export const CABIN_CHECK_IN_DEADLINE = "11h20";
export const CABIN_ROUTE_URL = "https://www.google.com/maps/dir/?api=1&destination=-22.7555867%2C-41.8859783";
export const GOOGLE_REVIEW_URL = "https://g.page/r/CaGxIZO6SS1CECE/review";

// Partner tours do not use a fixed cabin meeting point. For a mixed
// package, the cabin instructions apply only to the matching segments.
const CABIN_TOURS = new Set(["escuna", "buggy", "mergulho"]);
export const hasCabinCheckIn = (tourKey?: string, packageTourKeys?: readonly string[]) =>
  (packageTourKeys?.length ? packageTourKeys : tourKey ? [tourKey] : []).some((key) => CABIN_TOURS.has(key));

const localDateKey = (date: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

export function googleReviewWhatsApp(phone: string, tripDate: string | null, completed: boolean, customerName?: string | null, tourName?: string | null, now = new Date()) {
  const digits = phone.replace(/\D/g, "").replace(/^00/, "");
  if (!completed || !tripDate || !/^\d{4}-\d{2}-\d{2}$/.test(tripDate) ||
      tripDate > localDateKey(now) || !/^[1-9]\d{9,14}$/.test(digits)) return null;

  const message = buildGoogleReviewMessage(googleReviewLanguage(digits), GOOGLE_REVIEW_URL, customerName, tourName);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
