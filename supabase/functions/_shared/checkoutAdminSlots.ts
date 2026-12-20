import { isTravelDate } from "./tourAvailability.ts";

const slotFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export const isSlotTourKey = (key: unknown): key is string =>
  typeof key === "string" && /^[a-z0-9_-]{1,80}$/.test(key) &&
  key !== "almoco" && !/(^|[_-])lancha($|[_-])/.test(key);

export function slotLocalTime(iso: string) {
  const pieces = slotFormat.formatToParts(new Date(iso));
  const pick = (key: string) => pieces.find((piece) => piece.type === key)?.value;
  return { date: `${pick("year")}-${pick("month")}-${pick("day")}`, time: `${pick("hour")}:${pick("minute")}` };
}

export function brasiliaSlotInstant(date: unknown, time: unknown): string | null {
  if (!isTravelDate(date) || typeof time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  // Brasília follows UTC-03 today. Fail closed if the time-zone rules change.
  const instant = new Date(`${date}T${time}:00-03:00`).toISOString();
  const roundTrip = slotLocalTime(instant);
  return roundTrip.date === date && roundTrip.time === time ? instant : null;
}

export function slotDayRange(date: unknown) {
  const from = brasiliaSlotInstant(date, "00:00");
  if (!from) return null;
  const next = new Date(new Date(from).getTime() + 86_400_000).toISOString().slice(0, 10);
  const until = brasiliaSlotInstant(next, "00:00");
  return until ? { from, until } : null;
}

export function eligibleSlotTour(tour: {key: string; nome_pt: string}) {
  return isSlotTourKey(tour.key) && !/\blancha\b/i.test(tour.nome_pt);
}
