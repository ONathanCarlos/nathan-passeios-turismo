import type { IssuedVoucherItem } from "./db";

const ONIX_DEPARTURE_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function voucherDepartureTime(value?: string): string {
  const ms = value ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ONIX_DEPARTURE_TIME.format(ms) : "";
}

export function paidVoucherTourLine(item: Pick<IssuedVoucherItem, "name" | "departure_at">): string {
  const localTime = voucherDepartureTime(item.departure_at);
  return localTime ? `${item.name} às ${localTime}` : item.name;
}
