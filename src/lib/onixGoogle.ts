export const CABIN_ADDRESS = "Praça Santos Dumont, Cabine 03, Armação dos Búzios - RJ";
export const CABIN_CHECK_IN_DEADLINE = "11h20";
export const CABIN_ROUTE_URL = "https://www.google.com/maps/dir/?api=1&destination=-22.7555867%2C-41.8859783";
export const GOOGLE_REVIEW_URL = "https://g.page/r/CaGxIZO6SS1CECE/review";

// Only reuse the existing cabin instructions for known tours. A mixed package
// needs the cabin only if one of its actual segments uses it.
const CABIN_TOURS = new Set(["escuna", "catamara", "buggy", "cabofrio", "jardineira", "mergulho"]);
export const hasCabinCheckIn = (tourKey?: string, packageTourKeys?: readonly string[]) =>
  (packageTourKeys?.length ? packageTourKeys : tourKey ? [tourKey] : []).some((key) => CABIN_TOURS.has(key));

const localDateKey = (date: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

export function googleReviewWhatsApp(phone: string, tripDate: string | null, completed: boolean, now = new Date()) {
  const digits = phone.replace(/\D/g, "");
  if (!completed || !tripDate || !/^\d{4}-\d{2}-\d{2}$/.test(tripDate) ||
      tripDate > localDateKey(now) || !/^[1-9]\d{9,14}$/.test(digits)) return null;

  const message = `Olá! Obrigado por passear com a Ônix Turismo Búzios. Se quiser, conte como foi sua experiência em uma avaliação no Google: ${GOOGLE_REVIEW_URL}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
