import type { VoucherPaymentStatus } from "./db";
import type { Lang } from "./i18n";

type Copy = Record<Lang, Record<VoucherPaymentStatus, readonly [label: string, note: string]>>;
const copy: Copy = {
  pt: {
    pending: ["Aguardando pagamento", "A vaga ainda não está garantida. Acompanhe a atualização por este link."],
    paid: ["Pagamento aprovado", "A Ônix recebeu a confirmação do pagamento. Confira as orientações do passeio neste voucher."],
    payment_review: ["Pagamento em análise", "A Ônix está verificando o pagamento. Não faça outro pagamento antes de falar com a equipe."],
    closed: ["Pagamento encerrado", "Esta tentativa foi encerrada sem confirmação. Fale com a Ônix para saber como prosseguir."],
  },
  es: {
    pending: ["Pago pendiente", "La plaza aún no está garantizada. Consulta las novedades en este enlace."],
    paid: ["Pago aprobado", "Ônix recibió la confirmación del pago. Consulta las indicaciones del paseo en este vale."],
    payment_review: ["Pago en revisión", "Ônix está verificando el pago. No realices otro pago antes de hablar con nuestro equipo."],
    closed: ["Pago cerrado", "Este intento se cerró sin confirmación. Contacta con Ônix para saber cómo continuar."],
  },
  en: {
    pending: ["Awaiting payment", "Your place is not guaranteed yet. Check this link for updates."],
    paid: ["Payment approved", "Ônix received payment confirmation. Check this voucher for your tour instructions."],
    payment_review: ["Payment under review", "Ônix is checking your payment. Please contact us before making another payment."],
    closed: ["Payment attempt closed", "This attempt closed without confirmation. Contact Ônix for help with the next step."],
  },
  fr: {
    pending: ["En attente de paiement", "Votre place n’est pas encore garantie. Consultez ce lien pour suivre la situation."],
    paid: ["Paiement approuvé", "Ônix a reçu la confirmation du paiement. Consultez ce voucher pour les consignes de l’excursion."],
    payment_review: ["Paiement en cours de vérification", "Ônix vérifie le paiement. Contactez notre équipe avant de payer à nouveau."],
    closed: ["Tentative de paiement clôturée", "Cette tentative a été clôturée sans confirmation. Contactez Ônix pour connaître la suite."],
  },
  it: {
    pending: ["In attesa di pagamento", "Il posto non è ancora garantito. Consulta questo link per gli aggiornamenti."],
    paid: ["Pagamento approvato", "Ônix ha ricevuto la conferma del pagamento. Consulta le indicazioni del tour in questo voucher."],
    payment_review: ["Pagamento in verifica", "Ônix sta verificando il pagamento. Contatta il nostro team prima di pagare di nuovo."],
    closed: ["Tentativo di pagamento chiuso", "Il tentativo si è chiuso senza conferma. Contatta Ônix per sapere come proseguire."],
  },
};

export function voucherPaymentDisplay(status: unknown, lang: Lang) {
  if (status !== "pending" && status !== "paid" && status !== "payment_review" && status !== "closed") return null;
  const [label, note] = copy[lang][status];
  return { status, label, note };
}
