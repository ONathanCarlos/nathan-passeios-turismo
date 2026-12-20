export type AdminPaymentState = "pending"|"paid"|"closed"|"payment_review";
export function safeAdminPaymentState(value: unknown): AdminPaymentState|null {
  switch (value) {
    case "pending": case "paid": case "closed": case "payment_review": return value;
    default: return null;
  }
}
