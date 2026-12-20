// Shared wire contract. Exact pre-hold failures only. In particular, a 503,
// timeout or provider rejection never proves there is no payable order.
const beforeHold = new Set([
  "purchase_unavailable", "selection_unverified", "insufficient_seats",
  "price_changed_review", "terms_unverified", "invalid_checkout",
]);

export function confirmedBeforeHold(code: unknown,status: number): boolean {
  return (status === 400 || status === 409) && typeof code === "string" && beforeHold.has(code);
}

export function knownStartRefusal(payload: unknown,status: number): "availability"|"review"|null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const x=payload as Record<string, unknown>;
  if (x.ok !== false || x.startOutcome !== "not_started" || !confirmedBeforeHold(x.error,status)) return null;
  return x.error === "insufficient_seats" ? "availability" : "review";
}
