import { safeAdminPaymentState } from "../../../supabase/functions/_shared/checkoutAdminPayment";

const labels = {
  pending: "Pagamento aguardando confirmação",
  paid: "Pagamento aprovado",
  closed: "Pagamento não concluído",
  payment_review: "Pagamento em revisão",
};

export function AdminPaymentBadge({status}: {status:unknown}) {
  const value=safeAdminPaymentState(status);
  if (!value) return null;
  return <div className={"mt-1 text-[10px] font-semibold " + (value === "paid" ? "text-emerald-200" : "text-amber-200")}>
    {labels[value]}
  </div>;
}
