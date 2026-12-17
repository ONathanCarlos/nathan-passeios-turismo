// Isolated simulator. No provider requests, secrets, customer records, or storage.
export type PilotMethod = "pix" | "credit";
export type PilotPhase = "prebooked" | "awaiting" | "paid" | "confirmed" | "expired";
export interface PilotBooking {
  phase: PilotPhase;
  method: PilotMethod;
  fullCents: number;
  releaseId?: string;
  expiresAt?: number;
  paymentId?: string;
}

export type SimulatedReceipt = {
  releaseId: string;
  paymentId: string;
  amountCents: number;
  currency: "BRL" | string;
  method: PilotMethod;
  approved: boolean;
  environment: "simulation" | string;
};

const pricePattern = /^(\d{1,5})(?:[,.](\d{1,2}))?$/;
export function parseFullBrl(value: string): number | null {
  const match = value.trim().match(pricePattern);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents >= 100 && cents <= 1000000 ? cents : null;
}
export const formatPilotBrl = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function startPilot(method: PilotMethod, fullCents: number): PilotBooking {
  if (!["pix", "credit"].includes(method) || !Number.isInteger(fullCents) || fullCents < 100 || fullCents > 1000000) {
    throw new Error("invalid_full_amount_or_method");
  }
  return { phase: "prebooked", method, fullCents };
}
export function releasePilot(booking: PilotBooking, availabilityChecked: boolean, releaseId: string, now: number): PilotBooking {
  if (booking.phase !== "prebooked" || !availabilityChecked || !releaseId || !Number.isFinite(now)) return booking;
  return { ...booking, releaseId, expiresAt: now + 30 * 60_000, phase: "awaiting" };
}
export function expirePilot(booking: PilotBooking, now: number): PilotBooking {
  return booking.phase === "awaiting" && booking.expiresAt !== undefined && now >= booking.expiresAt
    ? { ...booking, phase: "expired" } : booking;
}
export function recordSimulation(booking: PilotBooking, receipt: SimulatedReceipt, now: number): PilotBooking {
  const current = expirePilot(booking, now);
  if (current.phase !== "awaiting" || !receipt.approved || receipt.environment !== "simulation" ||
      !current.releaseId || receipt.releaseId !== current.releaseId || !receipt.paymentId ||
      receipt.currency !== "BRL" || receipt.amountCents !== current.fullCents || receipt.method !== current.method) return current;
  return { ...current, phase: "paid", paymentId: receipt.paymentId };
}
export function confirmPilot(booking: PilotBooking): PilotBooking {
  return booking.phase === "paid" ? { ...booking, phase: "confirmed" } : booking;
}
