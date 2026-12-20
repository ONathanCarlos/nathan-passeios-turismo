import { OnlineCheckout, checkoutStaging, safeCheckoutVoucherPath, type CheckoutReview } from "./OnlineCheckout";
import { TourAvailability } from "@/components/TourAvailability";
import { availabilityCopy, isCountedTour, isTravelDate } from "@/lib/tourAvailability";
import { useEffect, useMemo, useRef, useState } from "react";
import { Lang, dict } from "@/lib/i18n";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PageShell } from "./PageShell";
import { PaymentMethodCards } from "@/components/PaymentMethodCards";
import { SummaryOutput } from "./SummaryOutput";
import { CABIN_ADDRESS, CABIN_CHECK_IN_DEADLINE, hasCabinCheckIn } from "@/lib/onixGoogle";
import { PhoneInput, PhoneValue, fullPhone } from "./PhoneInput";
import { toast } from "sonner";
import { TourDatePicker } from "./TourDatePicker";
import { PromoBanner } from "./PromoBanner";
import { QrPromoBoot } from "./QrPromo";
import { loadQrPromoForTour, subscribeQrPromo, qrReferencePrice, discountQrFare } from "@/lib/qrPromo";

import { TourKey, getTour } from "@/lib/tours";
import { TOUR_PRICES, formatBRL, tourPriceStatusText, COUPON_ELIGIBLE } from "@/lib/prices";
import { QR20_KEY, QR20_TERMS } from "@/lib/qr20Campaign";
import { forceRefreshCms, getCachedTour, getCmsTourPriceStatus, subscribeCmsCache } from "@/lib/cmsCache";
import {
  isExpired, isTester, isAdminMode, isWelcomeCouponEnabled, loadPromo, savePromo, markCouponUsed, normalizeCoupon, PromoData,
  validateSpecialCoupon, markSpecialUsed, SpecificCoupon,
} from "@/lib/promo";
import { createReservaInDb, createReservaVoucherInDb, issueReservaVouchers, saveVoucherMessageInDb, markCouponUsedInDb, syncLead, validateCouponInDb, type CheckoutSelection } from "@/lib/db";
import { buildBookingPriceBreakdown } from "@/lib/bookingPriceBreakdown";
import { calculateRegionalBookingFees, JARDINEIRA_FEE_PER_PERSON, REGIONAL_EMBARKATION_FEE_PER_PERSON } from "@/lib/regionalBookingFees";
import { Tag, ExternalLink, X, Info } from "lucide-react";
import {
  calculateBookingAmounts,
  calculateEmbarkationFee,
  cruiseFeeApplies,
  cruisePackageFeeApplies,
  packageIncludesCruiseFeeTour,
  CRUISE_CHILD_FEE_NOTICE,
  CRUISE_FEE_BOOKING_NOTICE,
  getCruiseEmbarkationFeePerPerson,
  LABELS,
  localDateKey,
  CRUISE_CALENDAR_PATH,
} from "@/lib/cruiseEmbarkation";
import { bookingDraftKey, BOOKING_DRAFT_TTL_MS, clearBookingDraft, dateFromLocalKey, readBookingDraft, saveBookingDraft } from "@/lib/bookingDraft";
import { isCardPayment, type PaymentMethod } from "@/lib/payment";
import { PAYMENT_PRICE_LABELS, roundMoney } from "@/lib/paymentPricing";
import { randomVoucherAccessToken, randomVoucherSecret } from "@/lib/vouchers";
import { formatArraialPassengerSummary } from "@/lib/arraialPassengerSummary";
import { BookingTermsConsent } from "@/components/BookingTermsConsent";
import { BOOKING_TERMS_VERSION } from "@/lib/bookingTerms";
import type { BookingTermsAcceptance } from "@/lib/db";
import { adminCouponAmount } from "@/lib/adminFixedCoupons";

/** Rótulos de pagamento em PT fixo para a mensagem do WhatsApp. */
const PAYMENT_PT: Record<PaymentMethod, string> = {
  cash: "Dinheiro",
  debit: "Cartão de débito",
  credit: "Cartão de crédito",
  pix: "Pix",
};

const COUPON_TEXT: Record<Lang, {
  placeholder: string; apply: string; obtain: string; useSaved: string; enter: string;
  notFound: string; expired: string; wrongPhone: string; used: string; wrongDate: string;
  needsReminder: string; needsIdle: string; applied: string; created: string;
  unavailable: string; qrExclusive: string; packageUnavailable: string;
}> = {
  pt: {
    placeholder: "Digite seu cupom", apply: "Aplicar", obtain: "Obter cupom", useSaved: "Usar meu cupom",
    enter: "Digite um código promocional.", notFound: "Cupom inválido ou inativo.", expired: "Cupom expirado.",
    wrongPhone: "Este cupom foi emitido para outro telefone.", used: "Este cupom já foi utilizado.",
    wrongDate: "Cupom indisponível nesta data.", needsReminder: "Este cupom exige aceite dos lembretes promocionais.",
    needsIdle: "Este cupom de recuperação ainda não está disponível.", applied: "Cupom aplicado",
    created: "Cupom criado e aplicado. Os preços já foram atualizados.",
    unavailable: "Cupons indisponíveis para este passeio.", qrExclusive: "Desconto QR ativo. Cupons não acumulam com QR.",
    packageUnavailable: "Pacotes promocionais não aceitam cupons.",
  },
  es: {
    placeholder: "Introduce tu cupón", apply: "Aplicar", obtain: "Obtener cupón", useSaved: "Usar mi cupón",
    enter: "Introduce un código promocional.", notFound: "Cupón inválido o inactivo.", expired: "El cupón ha caducado.",
    wrongPhone: "Este cupón fue emitido para otro teléfono.", used: "Este cupón ya fue utilizado.",
    wrongDate: "El cupón no está disponible en esta fecha.", needsReminder: "Este cupón requiere aceptar los recordatorios promocionales.",
    needsIdle: "Este cupón de recuperación aún no está disponible.", applied: "Cupón aplicado",
    created: "Cupón creado y aplicado. Los precios ya se actualizaron.",
    unavailable: "Cupones no disponibles para este paseo.", qrExclusive: "Descuento QR activo. Los cupones no se acumulan con QR.",
    packageUnavailable: "Los paquetes promocionales no aceptan cupones.",
  },
  en: {
    placeholder: "Enter your coupon", apply: "Apply", obtain: "Get a coupon", useSaved: "Use my coupon",
    enter: "Enter a promo code.", notFound: "Invalid or inactive coupon.", expired: "This coupon has expired.",
    wrongPhone: "This coupon was issued for another phone number.", used: "This coupon has already been used.",
    wrongDate: "This coupon is not available on this date.", needsReminder: "This coupon requires opting in to promotional reminders.",
    needsIdle: "This recovery coupon is not available yet.", applied: "Coupon applied",
    created: "Coupon created and applied. The prices have been updated.",
    unavailable: "Coupons are not available for this tour.", qrExclusive: "QR discount is active. Coupons cannot be combined with QR.",
    packageUnavailable: "Promotional packages do not accept coupons.",
  },
  fr: {
    placeholder: "Saisissez votre coupon", apply: "Appliquer", obtain: "Obtenir un coupon", useSaved: "Utiliser mon coupon",
    enter: "Saisissez un code promotionnel.", notFound: "Coupon invalide ou inactif.", expired: "Ce coupon a expiré.",
    wrongPhone: "Ce coupon a été émis pour un autre numéro.", used: "Ce coupon a déjà été utilisé.",
    wrongDate: "Ce coupon n'est pas disponible à cette date.", needsReminder: "Ce coupon exige l'inscription aux rappels promotionnels.",
    needsIdle: "Ce coupon de relance n'est pas encore disponible.", applied: "Coupon appliqué",
    created: "Coupon créé et appliqué. Les prix ont été mis à jour.",
    unavailable: "Les coupons ne sont pas disponibles pour cette excursion.", qrExclusive: "Réduction QR active. Les coupons ne se cumulent pas avec le QR.",
    packageUnavailable: "Les forfaits promotionnels n'acceptent pas les coupons.",
  },
  it: {
    placeholder: "Inserisci il tuo coupon", apply: "Applica", obtain: "Ottieni un coupon", useSaved: "Usa il mio coupon",
    enter: "Inserisci un codice promozionale.", notFound: "Coupon non valido o inattivo.", expired: "Questo coupon è scaduto.",
    wrongPhone: "Questo coupon è stato emesso per un altro numero.", used: "Questo coupon è già stato utilizzato.",
    wrongDate: "Questo coupon non è disponibile in questa data.", needsReminder: "Questo coupon richiede l'iscrizione ai promemoria promozionali.",
    needsIdle: "Questo coupon di recupero non è ancora disponibile.", applied: "Coupon applicato",
    created: "Coupon creato e applicato. I prezzi sono stati aggiornati.",
    unavailable: "Coupon non disponibili per questo tour.", qrExclusive: "Sconto QR attivo. I coupon non si sommano al QR.",
    packageUnavailable: "I pacchetti promozionali non accettano coupon.",
  },
};

const CRUISE_CALENDAR_LINK: Record<Lang, string> = {
  pt: "Confira o calendário de escalas da Prefeitura",
  es: "Consulta el calendario municipal de escalas",
  en: "View the city cruise-call calendar",
  fr: "Consulter le calendrier municipal des escales",
  it: "Consulta il calendario comunale degli scali",
};

const BOOKING_COPY: Record<Lang, {
  intro: string;
  formTitle: string;
  formSubtitle: string;
  reviewTitle: string;
  reviewSubtitle: string;
  summaryTitle: string;
  summaryEmpty: string;
}> = {
  pt: { intro: "Informe os dados do responsável e os detalhes do passeio para continuar.", formTitle: "Finalize sua reserva", formSubtitle: "Preencha os dados abaixo; o resumo será atualizado com a data, o pagamento e as taxas aplicáveis.", reviewTitle: "Confira sua reserva", reviewSubtitle: "Revise passeio, data, pagamento e valores antes de enviar pelo WhatsApp.", summaryTitle: "Resumo atualizado", summaryEmpty: "Informe a data, a quantidade de passageiros e a forma de pagamento para visualizar o total." },
  es: { intro: "Introduce los datos del responsable y los detalles del paseo para continuar.", formTitle: "Completa tu reserva", formSubtitle: "Completa los datos; el resumen se actualizará con la fecha, el pago y las tasas aplicables.", reviewTitle: "Revisa tu reserva", reviewSubtitle: "Revisa el paseo, la fecha, el pago y los valores antes de enviar por WhatsApp.", summaryTitle: "Resumen actualizado", summaryEmpty: "Introduce la fecha, la cantidad de pasajeros y el método de pago para ver el total." },
  en: { intro: "Enter the booking lead's details and tour information to continue.", formTitle: "Complete your booking", formSubtitle: "Fill in the details; the summary updates with the date, payment method, and applicable fees.", reviewTitle: "Review your booking", reviewSubtitle: "Review the tour, date, payment method, and prices before sending via WhatsApp.", summaryTitle: "Updated summary", summaryEmpty: "Enter the date, number of passengers, and payment method to see the total." },
  fr: { intro: "Indiquez les coordonnées du responsable et les détails de l'excursion pour continuer.", formTitle: "Finalisez votre réservation", formSubtitle: "Renseignez les données ; le récapitulatif sera actualisé avec la date, le paiement et les frais applicables.", reviewTitle: "Vérifiez votre réservation", reviewSubtitle: "Vérifiez l'excursion, la date, le paiement et les tarifs avant l'envoi par WhatsApp.", summaryTitle: "Récapitulatif actualisé", summaryEmpty: "Indiquez la date, le nombre de passagers et le mode de paiement pour afficher le total." },
  it: { intro: "Inserisci i dati del responsabile e i dettagli del tour per continuare.", formTitle: "Completa la prenotazione", formSubtitle: "Inserisci i dati; il riepilogo si aggiornerà con data, pagamento ed eventuali costi applicabili.", reviewTitle: "Controlla la prenotazione", reviewSubtitle: "Controlla tour, data, pagamento e prezzi prima dell'invio su WhatsApp.", summaryTitle: "Riepilogo aggiornato", summaryEmpty: "Inserisci la data, il numero di passeggeri e il metodo di pagamento per visualizzare il totale." },
};

interface Props {
  lang: Lang;
  onLangChange: (l: Lang) => void;
  onBack: () => void;
  title: string;
  backgroundImage: string;
  /** disable children section entirely (e.g. adults-only diving) */
  adultsOnly?: boolean;
  /** show CPF field below name (catamaran) */
  requireCpf?: boolean;
  /** banner text shown above form (e.g. age restriction notice) */
  notice?: string;
  /** require pousada fields (Arraial / Cabo Frio) */
  requirePousada?: boolean;
  /** tour key for price + coupon application */
  tourKey?: TourKey;
  availabilityDate?: string;
  onAvailabilityDateChange?: (date: string) => void;
  /** valor fixo de pacote promocional (R$). Cupons NÃO se aplicam. */
  packagePrice?: number;
  /** nome do passeio/pacote em português (usado na mensagem do WhatsApp) */
  titlePt?: string;
  /** nomes em português dos passeios vinculados ao pacote */
  packageTourNames?: string[];
  /** chaves dos passeios vinculados ao pacote */
  packageTourKeys?: string[];
  /** identificador estável do pacote, usado para separar o rascunho */
  bookingDraftId?: string;
  /** chave CMS do pacote para validar a composição no servidor */
  packageKey?: string;
}

const fieldClass =
  "bg-night/70 backdrop-blur-sm border-turquoise/40 text-foreground placeholder:text-foreground/50 focus-visible:ring-turquoise focus-visible:border-turquoise h-12";

type StandardOutput = {
  text: string;
  rows: { label: string; value: string }[];
  voucherWarning?: boolean;
  checkout?: CheckoutReview;
};

type PendingVoucherRequest = {
  reservationId: string;
  requestId: string;
  requestProof: string;
  idioma: Lang;
  totalPeople: number;
  tourKeys: string[];
  packageKey?: string;
  messageBase: string;
};

export const StandardForm = ({
  lang, onLangChange, onBack, title, backgroundImage,
  adultsOnly = false, requireCpf = false, notice, requirePousada = false, tourKey,
  packagePrice, titlePt, packageTourNames, packageTourKeys, bookingDraftId, packageKey, availabilityDate, onAvailabilityDateChange,
}: Props) => {
  const isPackage = typeof packagePrice === "number";
  const t = dict[lang];
  const draftKey = bookingDraftKey(tourKey, bookingDraftId, titlePt ?? title);
  const [initialDraft] = useState(() => readBookingDraft(draftKey));
  const [name, setName] = useState(initialDraft?.name ?? "");
  const [adultDetails, setAdultDetails] = useState(initialDraft?.adultDetails ?? []);
  const [childNames, setChildNames] = useState(initialDraft?.childNames ?? []);
  const [cpf, setCpf] = useState(initialDraft?.cpf ?? "");
  const [phone, setPhone] = useState<PhoneValue>(initialDraft?.phone ?? { ddi: "+55", number: "" });
  const [pax, setPax] = useState(initialDraft?.pax ?? "");
  const passengerCount = Math.min(100, Math.max(0, Math.floor(Number(pax) || 0)));
  const cabinCheckIn = hasCabinCheckIn(tourKey, packageTourKeys);
  const mixedCabinTours = cabinCheckIn && packageTourKeys?.some((key) => !hasCabinCheckIn(key))
    ? [...new Set(packageTourKeys)].filter((key) => hasCabinCheckIn(key)) as TourKey[]
    : [];
  const diving = tourKey === "mergulho" || !!packageTourKeys?.includes("mergulho");
  const passengerLabels = {
    pt: ["Nome do responsável", "Nome do adulto", "Nome da criança", "Tamanho da roupa", "Número do calçado"],
    es: ["Nombre del responsable", "Nombre del adulto", "Nombre del niño", "Talla de ropa", "Número de calzado"],
    en: ["Lead passenger name", "Adult name", "Child name", "Clothing size", "Shoe size"],
    fr: ["Nom du responsable", "Nom de l’adulte", "Nom de l’enfant", "Taille de vêtement", "Pointure"],
    it: ["Nome del responsabile", "Nome dell’adulto", "Nome del bambino", "Taglia abbigliamento", "Numero di scarpe"],
  }[lang];
  const updateAdult = (i: number, key: "name" | "clothing" | "shoe", value: string) => {
    setAdultDetails(old => {
      const next = [...old];
      next[i] = { name: "", clothing: "", shoe: "", ...next[i], [key]: value };
      return next;
    });
  };
  const [date, setDate] = useState<Date | undefined>(() => isTravelDate(availabilityDate) ? dateFromLocalKey(availabilityDate) : initialDraft ? dateFromLocalKey(initialDraft.date) : undefined);
  const [pousada, setPousada] = useState(initialDraft?.pousada ?? "");
  const [room, setRoom] = useState(initialDraft?.room ?? "");
  const [address, setAddress] = useState(initialDraft?.address ?? "");
  const [hasKids, setHasKids] = useState<"yes" | "no" | "">(initialDraft?.hasKids ?? "");
  const [kidsCount, setKidsCount] = useState(initialDraft?.kidsCount ?? "");
  const [ages, setAges] = useState<string[]>(initialDraft?.ages ?? []);
  const [payment, setPayment] = useState<PaymentMethod | "">(initialDraft?.payment ?? "");
  const [output, setOutput] = useState<StandardOutput | null>(null);
  const [savingReservation, setSavingReservation] = useState(false);
  const [pendingVoucher, setPendingVoucher] = useState<PendingVoucherRequest | null>(null);
  const [retryingVoucher, setRetryingVoucher] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const termsRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const termsTourKeys = packageTourKeys?.length ? packageTourKeys : tourKey ? [tourKey] : [];
  const termsRequired = termsTourKeys.some(key => key !== "almoco");
  const pendingSelectionFingerprint = useRef<string | null>(null);
  const voucherCredentials = useRef<{ requestId: string; requestProof: string; fingerprint: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [shake, setShake] = useState(0);
  const [appliedCoupon, setAppliedCoupon] = useState<PromoData | null>(null);
  const [appliedSpecial, setAppliedSpecial] = useState<SpecificCoupon | null>(null);
  const [appliedAdmin, setAppliedAdmin] = useState<{ code: string; fixedAmount: number } | null>(null);
  const [manualCode, setManualCode] = useState(initialDraft?.manualCode ?? "");
  const [couponPromptOpen, setCouponPromptOpen] = useState(false);
  const [qrPromoVersion, setQrPromoVersion] = useState(0);
  // O preço do passeio chega do CMS de forma assíncrona. Este contador força
  // o useMemo abaixo a reler TOUR_PRICES quando o cache for atualizado.
  const [cmsPriceVersion, setCmsPriceVersion] = useState(0);
  const priceStatus = tourKey ? getCmsTourPriceStatus(tourKey) : "ready";
  const cmsPrice = tourKey ? getCachedTour(tourKey)?.preco : null;
  const qrDiscountActive = !!loadQrPromoForTour(tourKey);
  const couponsAllowed = !qrDiscountActive;
  // Cupons NUNCA se aplicam a pacotes promocionais.
  const eligible = !isPackage && (tourKey ? COUPON_ELIGIBLE.has(tourKey) : false) && couponsAllowed;
  const couponText = COUPON_TEXT[lang];
  const savedPromo = loadPromo();
  const savedPromoAvailable = !!savedPromo && !isExpired(savedPromo)
    && (!savedPromo.cupomUsado || isTester(savedPromo) || isAdminMode());
  const requiredMsg = lang === "pt" ? "Preenchimento obrigatório" : lang === "es" ? "Campo obligatorio" : "Required field";
  const ineligibleMsg = isPackage ? couponText.packageUnavailable
    : qrDiscountActive ? couponText.qrExclusive
    : couponText.unavailable;

  useEffect(() => subscribeCmsCache(() => setCmsPriceVersion((version) => version + 1)), []);
  useEffect(() => subscribeQrPromo(() => setQrPromoVersion((version) => version + 1)), []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("nathan:booking-output", { detail: { hidden: !!output } }));
    return () => {
      window.dispatchEvent(new CustomEvent("nathan:booking-output", { detail: { hidden: false } }));
    };
  }, [output]);

  // Cupom efetivo (especial sobrescreve padrão)
  const effectiveCoupon = useMemo(() => !couponsAllowed ? null : appliedAdmin
    ? { code: appliedAdmin.code, fixedAmount: appliedAdmin.fixedAmount }
    : appliedSpecial
    ? { code: appliedSpecial.code, percent: appliedSpecial.percent }
    : appliedCoupon
    ? { code: appliedCoupon.cupom, percent: appliedCoupon.percentualDesconto }
    : null, [couponsAllowed, appliedAdmin, appliedSpecial, appliedCoupon]);
  const kidsN = Math.min(8, Math.max(0, parseInt(kidsCount) || 0));

  // Autopreenchimento: nome, whatsapp, email do mini cadastro
  useEffect(() => {
    const p = loadPromo();
    if (!p) return;
    if (!name) setName(p.nome);
    // whatsapp já vem como "+55 22 99999 9999" — extrair DDI/digits
    if (!phone.number) {
      const m = p.whatsapp.match(/^(\+\d+)\s*(.*)$/);
      if (m) {
        setPhone({ ddi: m[1], number: m[2].replace(/\D/g, "") });
      }
    }
    // (email não há campo no form base; mantido em localStorage)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyCouponCode = async (rawCode: string, promoOverride?: PromoData) => {
    const code = normalizeCoupon(rawCode).trim();
    if (!code) { toast.error(couponText.enter); return; }
    if (!eligible) { toast.error(ineligibleMsg); return; }
    const fixedAmount = adminCouponAmount(code);
    if (fixedAmount !== null || /^ADM\d+$/i.test(code)) {
      if (fixedAmount === null) { toast.error(couponText.notFound); return; }
      // Cupom manual de valor fixo: não depende de login ADM nem de Edge Functions.
      setAppliedAdmin({ code, fixedAmount });
      setAppliedSpecial(null);
      setAppliedCoupon(null);
      setManualCode(code);
      toast.success(`${couponText.applied}: ${code} · -${formatBRL(fixedAmount)}`);
      return;
    }
    const p = promoOverride ?? loadPromo();

    // Cupom de boas-vindas: o código só é aplicado se existir e estiver válido no banco.
    if (p && normalizeCoupon(p.cupom) === code) {
      if (isExpired(p)) { toast.error(couponText.expired); return; }
      if (p.cupomUsado && !isTester(p) && !isAdminMode()) { toast.error(couponText.used); return; }
      const enteredPhone = fullPhone(phone).replace(/\D/g, "");
      const couponPhone = p.whatsapp.replace(/\D/g, "");
      if (enteredPhone && couponPhone && enteredPhone !== couponPhone && !isTester(p) && !isAdminMode()) {
        toast.error(couponText.wrongPhone);
        return;
      }
      const validation = await validateCouponInDb(code, couponPhone || enteredPhone);
      if (!validation.ok) {
        const message = validation.reason === "expired" ? couponText.expired
          : validation.reason === "used" ? couponText.used
          : validation.reason === "wrong_phone" ? couponText.wrongPhone
          : couponText.notFound;
        toast.error(message);
        return;
      }
      const confirmed: PromoData = {
        ...p,
        cupom: validation.cupom?.codigo || p.cupom,
        percentualDesconto: Number(validation.cupom?.desconto_percentual ?? p.percentualDesconto),
        expiraEm: validation.cupom?.expira_em || p.expiraEm,
        cupomUsado: false,
      };
      savePromo(confirmed);
      setManualCode(confirmed.cupom);
      setAppliedCoupon(confirmed);
      setAppliedSpecial(null);
      setAppliedAdmin(null);
      toast.success(`${couponText.applied}: ${confirmed.cupom} · -${confirmed.percentualDesconto}%`);
      return;
    }

    const v = validateSpecialCoupon(code, { promo: p, name, whatsapp: fullPhone(phone) });
    if (!v.ok) {
      const msg = v.reason === "not_found" ? couponText.notFound
        : v.reason === "wrong_date" ? couponText.wrongDate
        : v.reason === "needs_reminder" ? couponText.needsReminder
        : v.reason === "needs_idle" ? couponText.needsIdle
        : couponText.used;
      toast.error(msg);
      return;
    }
    setAppliedSpecial(v.coupon!);
    setAppliedAdmin(null);
    setAppliedCoupon(null); // especial substitui padrão
    toast.success(`${couponText.applied}: ${v.coupon!.code} · -${v.coupon!.percent}%`);
  };

  const requestWelcomeCoupon = () => {
    if (!isWelcomeCouponEnabled()) {
      toast.error(lang === "pt" ? "O cupom de boas-vindas está indisponível agora."
        : lang === "es" ? "El cupón de bienvenida no está disponible ahora."
        : lang === "fr" ? "Le coupon de bienvenue n'est pas disponible actuellement."
        : lang === "it" ? "Il coupon di benvenuto non è disponibile al momento."
        : "The welcome coupon is not available right now.");
      return;
    }
    if (!eligible) { toast.error(ineligibleMsg); return; }
    const saved = loadPromo();
    if (saved && !isExpired(saved) && (!saved.cupomUsado || isTester(saved) || isAdminMode())) {
      setManualCode(saved.cupom);
      void applyCouponCode(saved.cupom, saved);
      return;
    }
    setCouponPromptOpen(true);
  };

  const tryApplyManual = () => { void applyCouponCode(manualCode); };

  // Cálculo de preço (quando aplicável)
  const cruiseFeePerPerson = getCruiseEmbarkationFeePerPerson(tourKey, packageTourKeys);
  const priceInfo = useMemo(() => {
    if (isPackage) {
      // Pacote promocional: valor fixo por passageiro, sem cupons/QR.
      const paxN = Math.max(1, parseInt(pax) || 1);
      const original = (packagePrice as number) * paxN;
      const feeApplies = cruisePackageFeeApplies(packageTourKeys, date);
      const feeChildAges = !adultsOnly && hasKids === "yes" ? ages.slice(0, kidsN) : [];
      const embarkation = calculateEmbarkationFee(
        feeApplies,
        Math.max(0, parseInt(pax) || 0),
        feeChildAges,
        cruiseFeePerPerson,
      );
      const amounts = calculateBookingAmounts(original, embarkation.amount, isCardPayment(payment));
      return {
        original, discount: 0, fareFinal: original,
        unitPriceCashPix: packagePrice as number, unitPriceBeforeCoupon: packagePrice as number,
        embarkationPassengerCount: embarkation.passengerCount, embarkationFee: embarkation.amount,
        embarkationFeePerPerson: cruiseFeePerPerson,
        localEmbarkationFee: 0, jardineiraFee: 0, regionalFeePassengerCount: 0,
        ...amounts, final: amounts.total,
        cashPixTotal: calculateBookingAmounts(original, embarkation.amount, false).total,
        cardTotal: calculateBookingAmounts(original, embarkation.amount, true).total,
        meta: { value: packagePrice as number, from: false }, qrPercent: 0, qrKey: null, qrApplied: false, baseOriginal: original, referenceUnitPrice: packagePrice as number, isQr20: false,
      };
    }
    if (!tourKey || priceStatus !== "ready" || typeof cmsPrice !== "number") return null;
    const meta = { ...TOUR_PRICES[tourKey], value: cmsPrice };
    const paxN = Math.max(1, parseInt(pax) || 1);
    const halfN = (!adultsOnly && hasKids === "yes")
      ? ages.slice(0, kidsN).filter((a) => { const n = parseInt(a); return n >= 6 && n <= 10; }).length
      : 0;
    const adultKidsN = (!adultsOnly && hasKids === "yes")
      ? ages.slice(0, kidsN).filter((a) => { const n = parseInt(a); return !isNaN(n) && n > 10; }).length
      : 0;
    // Crianças até 5 anos: grátis. 6–10: meia. Acima de 10: tarifa de adulto.
    // Lancha: valor fixo "a partir de" (não multiplica por pax)
    const qr = loadQrPromoForTour(tourKey);
    const referenceUnitPrice = qrReferencePrice(meta.value, qr);
    const baseOriginal = meta.from
      ? referenceUnitPrice
      : (paxN + adultKidsN) * referenceUnitPrice + halfN * (referenceUnitPrice / 2);
    const original = discountQrFare(baseOriginal, qr);
    const fixedDiscount = effectiveCoupon && "fixedAmount" in effectiveCoupon ? effectiveCoupon.fixedAmount : null;
    // O desconto fixo é por passagem: inteira recebe o valor nominal,
    // meia recebe metade e crianças gratuitas não recebem desconto.
    // Passeios de preço fechado ("a partir de") recebem um único desconto.
    const fullFareCount = meta.from ? 1 : paxN + adultKidsN;
    const halfFareCount = meta.from ? 0 : halfN;
    const fixedCouponDiscount = fixedDiscount == null ? 0 : roundMoney(
      fullFareCount * Math.min(meta.value, fixedDiscount) +
      halfFareCount * Math.min(meta.value / 2, fixedDiscount / 2)
    );
    const discount = fixedDiscount != null
      ? Math.min(original, fixedCouponDiscount)
      : effectiveCoupon && "percent" in effectiveCoupon ? (original * (effectiveCoupon.percent ?? 0)) / 100 : 0;
    const fareFinal = Math.max(0, roundMoney(original - discount));
    const unitPriceBeforeCoupon = discountQrFare(referenceUnitPrice, qr);
    const unitPriceCashPix = fixedDiscount != null
      ? Math.max(0, roundMoney(unitPriceBeforeCoupon - fixedDiscount))
      : unitPriceBeforeCoupon - (unitPriceBeforeCoupon * (effectiveCoupon && "percent" in effectiveCoupon ? (effectiveCoupon.percent ?? 0) : 0)) / 100;
    const feeApplies = cruiseFeeApplies(tourKey, date);
    const feeChildAges = !adultsOnly && hasKids === "yes" ? ages.slice(0, kidsN) : [];
    const embarkation = calculateEmbarkationFee(
      feeApplies,
      Math.max(0, parseInt(pax) || 0),
      feeChildAges,
      cruiseFeePerPerson,
    );
    const regionalFeeChildren = !adultsOnly && hasKids === "yes" ? kidsN : 0;
    const regionalFees = calculateRegionalBookingFees(
      tourKey,
      Math.max(0, parseInt(pax) || 0),
      regionalFeeChildren,
    );
    const extraFees = embarkation.amount + regionalFees.embarkationFee + regionalFees.jardineiraFee;
    // O desconto por passagem também é refletido no cartão, sem alterar taxas.
    const amountsFor = (card: boolean) =>
      calculateBookingAmounts(fareFinal, extraFees, card);
    const amounts = amountsFor(isCardPayment(payment));
    const cashPixTotal = amountsFor(false).total;
    const cardTotal = amountsFor(true).total;
    return {
      original, discount, fareFinal, unitPriceCashPix, unitPriceBeforeCoupon, cashPixTotal, cardTotal, ...amounts, final: amounts.total,
      embarkationPassengerCount: embarkation.passengerCount,
      embarkationFee: embarkation.amount,
      embarkationFeePerPerson: cruiseFeePerPerson,
      localEmbarkationFee: regionalFees.embarkationFee,
      jardineiraFee: regionalFees.jardineiraFee,
      regionalFeePassengerCount: regionalFees.passengerCount,
      meta, qrPercent: qr?.percent ?? 0, qrKey: qr?.campaign ?? null, qrApplied: !!qr, baseOriginal, referenceUnitPrice, isQr20: qr?.campaign === QR20_KEY,
    };
  }, [tourKey, pax, hasKids, ages, kidsN, adultsOnly, effectiveCoupon, isPackage, packagePrice, packageTourKeys, cruiseFeePerPerson, priceStatus, cmsPrice, date, payment, qrPromoVersion]);

  const cruiseFeeActive = tourKey
    ? cruiseFeeApplies(tourKey, date)
    : isPackage && cruisePackageFeeApplies(packageTourKeys, date);
  const cruiseCalendarLinkVisible = tourKey === "escuna" || tourKey === "catamara"
    || (isPackage && packageIncludesCruiseFeeTour(packageTourKeys));
  const livePriceRows = useMemo(() => {
    if (!priceInfo || !payment) return [];
    const itemizeFare = priceInfo.embarkationFee > 0 || priceInfo.localEmbarkationFee > 0 || priceInfo.jardineiraFee > 0;
    const rows: { label: string; value: string; total?: boolean }[] = itemizeFare ? [{
      label: isCardPayment(payment) ? PAYMENT_PRICE_LABELS[lang].tourFareCard : PAYMENT_PRICE_LABELS[lang].tourFareCashPix,
      value: formatBRL(priceInfo.fareForPayment),
    }] : [];
    if (priceInfo.embarkationFee > 0) rows.push({ label: `${LABELS[lang].embarkationFee} (${priceInfo.embarkationPassengerCount} ${LABELS[lang].feePerPassenger} × ${formatBRL(priceInfo.embarkationFeePerPerson)})`, value: formatBRL(priceInfo.embarkationFee) });
    if (priceInfo.localEmbarkationFee > 0) rows.push({ label: `${LABELS[lang].localEmbarkationFee} (${priceInfo.regionalFeePassengerCount} ${LABELS[lang].passengerUnit} × ${formatBRL(REGIONAL_EMBARKATION_FEE_PER_PERSON)})`, value: formatBRL(priceInfo.localEmbarkationFee) });
    if (priceInfo.jardineiraFee > 0) rows.push({ label: `${LABELS[lang].jardineiraFee} (${priceInfo.regionalFeePassengerCount} ${LABELS[lang].passengerUnit} × ${formatBRL(JARDINEIRA_FEE_PER_PERSON)})`, value: formatBRL(priceInfo.jardineiraFee) });
    rows.push({ label: LABELS[lang].totalDue, value: formatBRL(priceInfo.final), total: true });
    return rows;
  }, [priceInfo, payment, lang]);

  useEffect(() => {
    if (output) {
      clearBookingDraft(draftKey);
      return;
    }
    const hasDraftData = !!(name || cpf || phone.number || pax || date || pousada || room || address
      || hasKids || kidsCount || ages.some(Boolean) || payment || manualCode);
    if (!hasDraftData) {
      clearBookingDraft(draftKey);
      return;
    }
    const saved = saveBookingDraft(draftKey, {
      name, cpf, phone, pax, date: date ? localDateKey(date) : "", pousada, room, address,
      hasKids, kidsCount, ages, adultDetails, childNames, payment, manualCode,
    });
    if (!saved) return;
    const expiry = window.setTimeout(() => {
      clearBookingDraft(draftKey);
      setName(""); setCpf(""); setPhone({ ddi: "+55", number: "" }); setPax("");
      setDate(undefined); setPousada(""); setRoom(""); setAddress("");
      setHasKids(""); setKidsCount(""); setAges([]); setAdultDetails([]); setChildNames([]); setPayment(""); setManualCode("");
      setAppliedCoupon(null); setAppliedSpecial(null); setAppliedAdmin(null); setErrors({});
      setTermsAccepted(false); termsRequest.current = null;
      toast.info(lang === "pt" ? "Os dados da reserva expiraram após 10 minutos. Preencha novamente." : "Booking details expired after 10 minutes. Please fill them in again.");
    }, BOOKING_DRAFT_TTL_MS);
    return () => window.clearTimeout(expiry);
  }, [draftKey, output, name, cpf, phone, pax, date, pousada, room, address, hasKids, kidsCount, ages, adultDetails, childNames, payment, manualCode, lang]);

  if (!adultsOnly && ages.length !== kidsN && hasKids === "yes") {
    const next = [...ages];
    while (next.length < kidsN) next.push("");
    next.length = kidsN;
    setAges(next);
  }

  const setAge = (i: number, v: string) => {
    const next = [...ages]; next[i] = v; setAges(next);
  };

  const ageBadge = (raw: string) => {
    const a = parseInt(raw);
    if (isNaN(a)) return null;
    if (a <= 5) return { text: t.free, cls: "text-emerald-300" };
    if (a >= 6 && a <= 10) return { text: t.half, cls: "text-amber-300" };
    return null;
  };

  const { freeCount, halfCount } = useMemo(() => {
    if (adultsOnly || hasKids !== "yes") return { freeCount: 0, halfCount: 0 };
    let f = 0, h = 0;
    ages.slice(0, kidsN).forEach((r) => {
      const a = parseInt(r);
      if (isNaN(a)) return;
      if (a <= 5) f++; else if (a <= 10) h++;
    });
    return { freeCount: f, halfCount: h };
  }, [ages, kidsN, hasKids, adultsOnly]);

  const paymentLabel = (p: PaymentMethod) =>
    ({ cash: t.cash, debit: t.debit, credit: t.credit, pix: t.pix }[p]);

  const handleGenerate = async () => {
    if (savingReservation) return;
    if (tourKey && priceStatus !== "ready") {
      toast.error(tourPriceStatusText(priceStatus, lang));
      if (priceStatus === "error") void forceRefreshCms.tours();
      return;
    }
    const newErrors: Record<string, boolean> = {};
    if (!name.trim()) newErrors.name = true;
    for (let i = 0; i < passengerCount; i++) {
      if (i > 0 && !adultDetails[i]?.name.trim()) newErrors[`adult${i}`] = true;
      if (diving && !adultDetails[i]?.clothing.trim()) newErrors[`clothing${i}`] = true;
      if (diving && !adultDetails[i]?.shoe.trim()) newErrors[`shoe${i}`] = true;
    }
    if (requireCpf && !cpf) newErrors.cpf = true;
    if (!phone.number) newErrors.phone = true;
    if (!pax || !Number.isInteger(Number(pax)) || Number(pax) < 1 || Number(pax) > 100) newErrors.pax = true;
    if (!date) newErrors.date = true;
    if (requirePousada && !pousada) newErrors.pousada = true;
    if (requirePousada && !room) newErrors.room = true;
    if (requirePousada && !address) newErrors.address = true;
    if (!adultsOnly && !hasKids) newErrors.hasKids = true;
    if (!adultsOnly && hasKids === "yes") {
      const enteredKidsCount = Number(kidsCount);
      const validKidsCount = Number.isInteger(enteredKidsCount) && enteredKidsCount >= 1 && enteredKidsCount <= 8;
      if (!validKidsCount) newErrors.kidsCount = true;
      if (validKidsCount) {
        for (let i = 0; i < enteredKidsCount; i += 1) {
          if (!childNames[i]?.trim()) newErrors[`childName${i}`] = true;
          const age = Number(ages[i]);
          if (ages[i]?.trim() === "" || !Number.isInteger(age) || age < 0 || age > 17) newErrors[`age${i}`] = true;
        }
      }
    }
    if (!payment) newErrors.payment = true;
    if (termsRequired && !termsAccepted) newErrors.terms = true;

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      setShake((s) => s + 1);
      toast.error(t.required);
      // Focus first invalid field
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(".field-error input, .field-error [role='combobox'], .field-error button[role='radio'], .field-error button");
        el?.focus();
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }
    setErrors({});
    const dateStr = date!.toLocaleDateString(lang === "pt" ? "pt-BR" : lang === "es" ? "es-ES" : lang === "fr" ? "fr-FR" : lang === "it" ? "it-IT" : "en-GB");
    const rows: { label: string; value: string }[] = [];
    const priceLines = priceInfo ? buildBookingPriceBreakdown(priceInfo, effectiveCoupon) : [];
    const itemizeFare = !!priceInfo && (priceInfo.embarkationFee > 0 || priceInfo.localEmbarkationFee > 0 || priceInfo.jardineiraFee > 0);
    rows.push({ label: passengerLabels[0], value: name });
    for (let i = 0; i < passengerCount; i++) {
      if (i > 0) rows.push({ label: `${passengerLabels[1]} ${i+1}`, value: adultDetails[i]?.name ?? "" });
      if (diving) rows.push({ label: `${passengerLabels[1]} ${i+1} · ${passengerLabels[3]} / ${passengerLabels[4]}`, value: `${adultDetails[i]?.clothing} / ${adultDetails[i]?.shoe}` });
    }
    if (!adultsOnly && hasKids === "yes") for (let i = 0; i < kidsN; i++) rows.push({ label: `${passengerLabels[2]} ${i+1}`, value: `${childNames[i]} (${ages[i]} ${t.ageYears})` });
    if (requireCpf) rows.push({ label: "CPF", value: cpf });
    rows.push({ label: t.sumPhone, value: fullPhone(phone) });
    rows.push({ label: t.sumDate, value: dateStr });
    if (cruiseFeeActive) {
      rows.push({
        label: lang === "pt" ? "Aviso de embarque" : lang === "es" ? "Aviso de embarque" : lang === "fr" ? "Avis d'embarquement" : lang === "it" ? "Avviso d'imbarco" : "Boarding notice",
        value: CRUISE_FEE_BOOKING_NOTICE[lang](cruiseFeePerPerson),
      });
    }
    rows.push({ label: t.sumPax, value: pax });
    if (!adultsOnly && hasKids === "yes" && kidsN > 0) {
      rows.push({ label: t.sumChildren, value: `${kidsN} (${ages.slice(0, kidsN).filter(Boolean).map((a) => `${a} ${t.ageYears}`).join(", ")})` });
      rows.push({ label: t.sumFree, value: String(freeCount) });
      rows.push({ label: t.sumHalf, value: String(halfCount) });
    }
    if (requirePousada) {
      rows.push({ label: t.sumPousada, value: pousada });
      rows.push({ label: t.sumRoom, value: room });
      rows.push({ label: t.sumAddress, value: address });
    }
    rows.push({ label: t.sumPay, value: paymentLabel(payment as PaymentMethod) });

    for (const item of priceLines) {
      if (item.kind === "coupon") rows.push({ label: "Cupom", value: item.fixedAmount != null ? `${item.code} (-${formatBRL(priceInfo.discount)})` : `${item.code} (-${item.percent}%)` });
      if (item.kind === "qr") rows.push({ label: "Desconto QR Code", value: priceInfo?.isQr20 ? QR20_TERMS[lang] : `-${item.percent}%` });
      if (item.kind === "fare" && itemizeFare) rows.push({ label: isCardPayment(payment) ? PAYMENT_PRICE_LABELS[lang].tourFareCard : PAYMENT_PRICE_LABELS[lang].tourFareCashPix, value: formatBRL(item.amount) });
      if (item.kind === "embarkation") {
        rows.push({
          label: `${LABELS[lang].embarkationFee} (${item.passengers} ${LABELS[lang].feePerPassenger} × ${formatBRL(priceInfo.embarkationFeePerPerson)})`,
          value: formatBRL(item.amount),
        });
      }
      if (item.kind === "localEmbarkation") {
        rows.push({
          label: `${LABELS[lang].localEmbarkationFee} (${item.passengers} ${LABELS[lang].passengerUnit} × ${formatBRL(REGIONAL_EMBARKATION_FEE_PER_PERSON)})`,
          value: formatBRL(item.amount),
        });
      }
      if (item.kind === "jardineira") {
        rows.push({
          label: `${LABELS[lang].jardineiraFee} (${item.passengers} ${LABELS[lang].passengerUnit} × ${formatBRL(JARDINEIRA_FEE_PER_PERSON)})`,
          value: formatBRL(item.amount),
        });
      }
      if (item.kind === "total") rows.push({ label: LABELS[lang].totalDue, value: formatBRL(item.amount) });
    }

    // ===== Mensagem WhatsApp: estrutura e rótulos SEMPRE em português =====
    // Dados digitados pelo cliente permanecem exatamente como inseridos.
    const msgTitle = titlePt || (tourKey ? getTour(tourKey, "pt").title : title);
    const lines = [
      `🚤 NOVA PRÉ-RESERVA — ${msgTitle}`,
      "Status: aguardando pagamento e confirmação da Ônix. Nenhuma cobrança foi feita nesta etapa; a vaga ainda não está garantida.",
      "",
    ];
    if (isPackage && packageTourNames?.length) {
      lines.push(`Passeios incluídos: ${packageTourNames.join(" & ")}.`);
    }
    lines.push(`👤 Responsável: ${name}`);
    for (let i = 0; i < passengerCount; i++) lines.push(`Adulto ${i+1}: ${i === 0 ? name : adultDetails[i]?.name}${diving ? ` — Roupa: ${adultDetails[i]?.clothing}; Calçado: ${adultDetails[i]?.shoe}` : ""}`);
    if (!adultsOnly && hasKids === "yes") for (let i = 0; i < kidsN; i++) lines.push(`Criança ${i+1}: ${childNames[i]} — ${ages[i]} anos`);
    if (requireCpf && cpf.trim()) lines.push(`🪪 CPF: ${cpf.trim()}`);
    lines.push(
      `📞 Telefone: ${fullPhone(phone)}`,
      `📅 Data: ${dateStr}`,
    );
    if (tourKey === "arraial") {
      lines.push(formatArraialPassengerSummary(Number.parseInt(pax, 10) || 0, !adultsOnly && hasKids === "yes" ? ages.slice(0, kidsN) : []));
    } else {
      lines.push(`👥 Passageiros Adultos: ${pax}`);
      if (cruiseFeeActive) {
        lines.push("⚓ Por conta do cruzeiro, o embarque será em píer privado. O local específico será informado pela equipe.");
      }
      if (!adultsOnly && hasKids === "yes" && kidsN > 0) {
        lines.push(`🧒 Crianças: ${kidsN} (idades: ${ages.slice(0, kidsN).filter(Boolean).join(", ")})`);
        if (freeCount > 0) lines.push(`🆓 Passageiros grátis: ${freeCount}`);
        if (halfCount > 0) lines.push(`½ Passageiros meia: ${halfCount}`);
      }
    }
    if (requirePousada) {
      if (pousada.trim()) lines.push(`🏨 Pousada: ${pousada.trim()}`);
      if (room.trim()) lines.push(`🔢 Quarto: ${room.trim()}`);
      if (address.trim()) lines.push(`📍 Endereço: ${address.trim()}`);
    }
    lines.push("");
    if (priceInfo) {
      lines.push("💰 VALORES DA RESERVA");
      for (const item of priceLines) {
        if (item.kind === "coupon") lines.push(item.fixedAmount != null ? `Cupom aplicado: ${item.code} (−${formatBRL(priceInfo.discount)})` : `Cupom aplicado: ${item.code} (−${item.percent}%)`);
        if (item.kind === "qr") lines.push(priceInfo.isQr20 ? `Desconto QR20: 20% sobre a tarifa cheia (${formatBRL(priceInfo.referenceUnitPrice)}), sem acúmulo.` : `Desconto QR Code: −${item.percent}%`);
        if (item.kind === "fare" && itemizeFare) lines.push(`Passeio (${isCardPayment(payment) ? "no cartão" : "dinheiro/Pix"}, após descontos): ${formatBRL(item.amount)}`);
        if (item.kind === "embarkation") {
          lines.push(`Taxa de embarque (${item.passengers} pessoa(s) × ${formatBRL(priceInfo.embarkationFeePerPerson)}): ${formatBRL(item.amount)}`);
        }
        if (item.kind === "localEmbarkation") {
          lines.push(`Taxa de embarque (${item.passengers} pessoa(s) × ${formatBRL(REGIONAL_EMBARKATION_FEE_PER_PERSON)}): ${formatBRL(item.amount)}`);
        }
        if (item.kind === "jardineira") {
          lines.push(`Taxa da jardineira (${item.passengers} pessoa(s) × ${formatBRL(JARDINEIRA_FEE_PER_PERSON)}): ${formatBRL(item.amount)}`);
        }
        if (item.kind === "total") lines.push(`💰 TOTAL A PAGAR: ${formatBRL(item.amount)}`);
      }
    }
    lines.push(`💳 Forma de pagamento: ${PAYMENT_PT[payment as PaymentMethod]} (preferência informada)`);
    if (cabinCheckIn) {
      lines.push(
        "",
        `📍 Local do Check-in${mixedCabinTours.length ? ` (${mixedCabinTours.map((key) => getTour(key, "pt").title).join(" / ")})` : ""}: ${CABIN_ADDRESS}.`,
        `🕐 Horário do Check-in: até às ${CABIN_CHECK_IN_DEADLINE}. Falar com Nathan ou Mary.`,
      );
    }
    lines.push("", "Podem confirmar a disponibilidade e me orientar sobre o pagamento, por favor?");
    const messageBase = lines.join("\n");
    const voucherTourKeys = packageTourKeys?.length ? packageTourKeys : tourKey ? [tourKey] : [];
    const totalPeople = Math.max(1, (parseInt(pax, 10) || 0) + (!adultsOnly && hasKids === "yes" ? kidsN : 0));
    const waPersist = fullPhone(phone);
    const reservationData = {
      nome: name,
      telefone: waPersist,
      destino: title,
      data_viagem: date ? localDateKey(date) : null,
      passageiros: parseInt(pax) || null,
      cupom_aplicado: effectiveCoupon?.code ?? null,
      valor_original: priceInfo?.isQr20 ? priceInfo.baseOriginal : priceInfo?.original ?? null,
      valor_com_desconto: priceInfo ? priceInfo.final : null,
    };
    const termsFingerprint = JSON.stringify({ reservationData, termsTourKeys, packageKey, lang, version: BOOKING_TERMS_VERSION });
    if (termsRequired && termsRequest.current?.fingerprint !== termsFingerprint) {
      termsRequest.current = { fingerprint: termsFingerprint, id: crypto.randomUUID() };
    }
    const termsAcceptance: BookingTermsAcceptance | undefined = termsRequired ? {
      accepted: true, version: BOOKING_TERMS_VERSION, request_id: termsRequest.current!.id,
      tour_keys: termsTourKeys, language: lang, package_key: packageKey,
    } : undefined;
    const reservationWithTerms = { ...reservationData, terms_acceptance: termsAcceptance };
    const checkoutSelection: CheckoutSelection | undefined =
      checkoutStaging && priceInfo && reservationData.data_viagem && voucherTourKeys.length > 0 &&
      (payment === "pix" || payment === "credit") &&
      voucherTourKeys.every(key => !/(^|[_-])lancha($|[_-])/i.test(key)) ? {
        version: 1, date: reservationData.data_viagem, tourKeys: voucherTourKeys,
        adults: parseInt(pax, 10), childAges: !adultsOnly && hasKids === "yes" ? ages.slice(0, kidsN).map(Number) : [],
        packageKey: packageKey ?? null, qrKey: priceInfo.qrKey, method: payment,
      } : undefined;
    const voucherFingerprint = JSON.stringify({ reservationData, totalPeople, idioma: lang, tourKeys: voucherTourKeys, packageKey, checkoutSelection });
    if (pendingSelectionFingerprint.current && pendingSelectionFingerprint.current !== voucherFingerprint) {
      toast.error(lang === "pt" ? "Ainda não confirmamos o salvamento anterior. Tente novamente com os mesmos dados." : "We have not confirmed the previous save. Retry with the same details.");
      return;
    }
    if (date && voucherTourKeys.length > 0 && voucherCredentials.current?.fingerprint !== voucherFingerprint) {
      voucherCredentials.current = {
        requestId: crypto.randomUUID(),
        requestProof: randomVoucherSecret(),
        fingerprint: voucherFingerprint,
      };
    }
    const voucherRequest = date && voucherTourKeys.length > 0 ? voucherCredentials.current : null;

    // A reserva permanece pendente até uma confirmação humana; abrir wa.me não
    // comprova que o texto foi efetivamente enviado.
    syncLead({ nome: name, telefone: waPersist, origem: tourKey ? `reserva:${tourKey}` : "reserva" });
    setSavingReservation(true);
    let savedId: string | null = null;
    let voucherUnavailable = false;
    let checkoutReview = false;
    if (checkoutSelection) pendingSelectionFingerprint.current = voucherFingerprint;
    for (let attempt = 0; attempt < 3 && !savedId; attempt += 1) {
      try {
        savedId = voucherRequest
          ? await createReservaVoucherInDb(reservationWithTerms, {
              ...voucherRequest,
              idioma: lang,
              totalPessoas: totalPeople,
              ...(checkoutSelection ? { checkoutSelection, onCheckoutReview: (eligible: boolean) => { checkoutReview = eligible; } } : {}),
            })
          : await createReservaInDb(reservationWithTerms);
      } catch {
        savedId = null;
      }
      if (!savedId && attempt < 2) await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
    }
    if (savedId && checkoutSelection) pendingSelectionFingerprint.current = null;
    if (!savedId && voucherRequest && !checkoutSelection) {
      // Contorna indisponibilidade de vouchers, mas exige registro do aceite.
      // Nunca salva sem aceite quando o backend de termos está indisponível.
      voucherUnavailable = true;
      for (let attempt = 0; attempt < 3 && !savedId; attempt += 1) {
        savedId = await createReservaInDb(reservationWithTerms);
        if (!savedId && attempt < 2) await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
      }
    }
    if (!savedId) {
      setSavingReservation(false);
      toast.error(lang === "pt"
        ? "Não conseguimos salvar sua reserva. Verifique sua conexão e tente novamente."
        : "We could not save your reservation. Check your connection and try again.");
      return;
    }
    if (voucherUnavailable) {
      setSavingReservation(false);
      setOutput({ text: messageBase, rows, voucherWarning: true });
      return;
    }
    if (voucherRequest) {
      const pending: PendingVoucherRequest = {
        reservationId: savedId,
        ...voucherRequest,
        idioma: lang,
        totalPeople,
        tourKeys: voucherTourKeys,
        packageKey,
        messageBase,
      };
      setPendingVoucher(pending);
      let issuedMessage: string | null = null;
      let voucherLink = "";
      for (let attempt = 0; attempt < 3 && !issuedMessage; attempt += 1) {
        try {
          const issued = await issueReservaVouchers({
            reservationId: pending.reservationId,
            requestId: pending.requestId,
            requestProof: pending.requestProof,
            accessToken: randomVoucherAccessToken(),
            idioma: pending.idioma,
            totalPessoas: pending.totalPeople,
            tourKeys: pending.tourKeys,
            packageKey: pending.packageKey,
            messageBase: pending.messageBase,
          });
          issuedMessage = issued.message;
          voucherLink = issued.voucher_url;
        } catch {
          if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
        }
      }
      if (issuedMessage) {
        setSavingReservation(false);
        setPendingVoucher(null);
        const checkout: CheckoutReview | undefined = checkoutReview && checkoutSelection && priceInfo ? {
            requestId: pending.requestId, proof: pending.requestProof, voucherPath: safeCheckoutVoucherPath(voucherLink),
            expectedCents: Math.round(priceInfo.final * 100), method: checkoutSelection.method,
            ages: checkoutSelection.childAges,
            packageKey: checkoutSelection.packageKey ?? undefined, qrKey: checkoutSelection.qrKey ?? undefined,
          } : undefined;
        setOutput({ text: issuedMessage, rows, checkout });
        return;
      }
      await saveVoucherMessageInDb({
        reservationId: pending.reservationId,
        requestId: pending.requestId,
        requestProof: pending.requestProof,
        message: messageBase,
      });
      setSavingReservation(false);
      setOutput({ text: messageBase, rows, voucherWarning: true });
      return;
    }
    setSavingReservation(false);
    setOutput({ text: messageBase, rows });
  };

  const retryVoucherIssue = async () => {
    if (!pendingVoucher || retryingVoucher) return;
    setRetryingVoucher(true);
    try {
      const issued = await issueReservaVouchers({
        reservationId: pendingVoucher.reservationId,
        requestId: pendingVoucher.requestId,
        requestProof: pendingVoucher.requestProof,
        accessToken: randomVoucherAccessToken(),
        idioma: pendingVoucher.idioma,
        totalPessoas: pendingVoucher.totalPeople,
        tourKeys: pendingVoucher.tourKeys,
        packageKey: pendingVoucher.packageKey,
        messageBase: pendingVoucher.messageBase,
      });
      setOutput((current) => current ? { ...current, text: issued.message, voucherWarning: false } : current);
      setPendingVoucher(null);
      toast.success(lang === "pt" ? "Vouchers gerados com sucesso." : lang === "es" ? "Vouchers generados correctamente." : lang === "fr" ? "Vouchers générés avec succès." : lang === "it" ? "Voucher generati correttamente." : "Vouchers generated successfully.");
    } catch {
      toast.error(lang === "pt" ? "Ainda não foi possível gerar o link. Sua reserva continua salva; tente novamente." : lang === "es" ? "Aún no se pudo generar el enlace. Tu reserva sigue guardada; inténtalo de nuevo." : lang === "fr" ? "Le lien n’a pas pu être généré. Votre réservation reste enregistrée ; réessayez." : lang === "it" ? "Non è stato possibile generare il link. La prenotazione è salvata; riprova." : "We could not generate the link yet. Your booking is saved; please retry.");
    } finally {
      setRetryingVoucher(false);
    }
  };

  const handleReservationSent = async () => {
    if (appliedSpecial) markSpecialUsed(appliedSpecial.code, name, fullPhone(phone));
    if (appliedCoupon) markCouponUsed();
    const cupomAplicado = effectiveCoupon?.code ?? null;
    if (cupomAplicado && !appliedAdmin) markCouponUsedInDb(cupomAplicado);
  };

  const clearErr = (k: string) => {
    if (errors[k]) setErrors((e) => { const n = { ...e }; delete n[k]; return n; });
  };

  const reset = () => {
    setName(""); setCpf(""); setPhone({ ddi: "+55", number: "" }); setPax("");
    setDate(undefined); setPousada(""); setRoom(""); setAddress(""); setManualCode("");
    setAppliedCoupon(null); setAppliedSpecial(null); setAppliedAdmin(null);
    setHasKids(""); setKidsCount(""); setAges([]); setAdultDetails([]); setChildNames([]); setPayment(""); setOutput(null);
    setPendingVoucher(null); voucherCredentials.current = null;
    setTermsAccepted(false); termsRequest.current = null;
  };

  if (output) {
    const adminOn = isAdminMode();
    return (
      <>
        {!adminOn && <QrPromoBoot lang={lang} />}
        {!adminOn && <PromoBanner lang={lang} tourKey={tourKey} />}
        <div>
          <PageShell title={title} lang={lang} onLangChange={onLangChange} onBack={onBack} backgroundImage={backgroundImage} wide step={3} heading={BOOKING_COPY[lang].reviewTitle} subheading={BOOKING_COPY[lang].reviewSubtitle} showPublicHeader={!adminOn}>
            <SummaryOutput checkout={output.checkout ? <OnlineCheckout review={output.checkout} lang={lang} onStarted={()=>setOutput(null)}/> : undefined} text={output.text} rows={output.rows} cabinCheckIn={cabinCheckIn} cabinTourNames={mixedCabinTours.map((key) => getTour(key, lang).title)} tourTitle={title} lang={lang} onReset={onBack} totalRowLabel={LABELS[lang].totalDue} onSend={handleReservationSent} voucherWarning={output.voucherWarning} onRetryVoucher={pendingVoucher ? retryVoucherIssue : undefined} retryingVoucher={retryingVoucher} />
          </PageShell>
        </div>
      </>
    );
  }

  const adminOn = isAdminMode();
  return (
    <>
      {!adminOn && <QrPromoBoot lang={lang} />}
      {!adminOn && (
        <PromoBanner
          lang={lang}
          tourKey={tourKey}
          forceOpen={couponPromptOpen}
          onForceOpenChange={setCouponPromptOpen}
          onPromoCreated={(p) => {
            if (!name) setName(p.nome);
            if (!phone.number) {
              const m = p.whatsapp.match(/^(\+\d+)\s*(.*)$/);
              if (m) setPhone({ ddi: m[1], number: m[2].replace(/\D/g, "") });
            }
            setCouponPromptOpen(false);
            setManualCode(p.cupom);
            void applyCouponCode(p.cupom, p);
          }}
        />
      )}
      <div>
      <PageShell title={title} lang={lang} onLangChange={onLangChange} onBack={onBack} backgroundImage={backgroundImage} wide step={2} heading={BOOKING_COPY[lang].formTitle} subheading={BOOKING_COPY[lang].formSubtitle} showPublicHeader={!adminOn}>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(22rem,.85fr)]">
        <div className="min-w-0">
        <p className="mb-4 rounded-xl border border-turquoise/15 bg-[#0a2030]/70 p-4 text-sm leading-relaxed text-foreground/90">{BOOKING_COPY[lang].intro}</p>
        {notice && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-400/30 bg-amber-500/5 px-3 py-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-200" aria-hidden="true" />
            <p className="text-xs font-normal text-amber-200/90 italic leading-relaxed">
              {notice}
            </p>
          </div>
        )}

        {/* Preço + Aplicar Cupom */}
        {(tourKey || isPackage) && (
          <div className="mb-5 glass-card rounded-2xl p-4 space-y-3">
            <div className="space-y-3">
              <div className="min-w-0">
                {priceInfo ? (
                  <>
                    {(effectiveCoupon || priceInfo.qrApplied) && (
                      <div className="mb-1 text-xs text-muted-foreground">
                        {formatBRL(priceInfo.qrApplied ? priceInfo.referenceUnitPrice : priceInfo.unitPriceBeforeCoupon)}
                      </div>
                    )}
                    {effectiveCoupon && <div className="mt-1 text-[11px] text-emerald-300 font-semibold">{effectiveCoupon.code} · {"fixedAmount" in effectiveCoupon ? `-${formatBRL(priceInfo.discount)}` : `-${effectiveCoupon.percent ?? 0}%`}</div>}
                    {priceInfo.qrApplied && <div className="mt-1 text-[11px] text-emerald-300 font-semibold">{priceInfo.isQr20 ? QR20_TERMS[lang] : `-${priceInfo.qrPercent}% via QR Code`}</div>}
                  </>
                ) : (
                  <div className="text-sm text-muted-foreground">{tourKey ? tourPriceStatusText(priceStatus, lang) : ""}</div>
                )}
                {tourKey && priceStatus === "error" && (
                  <button type="button" className="mt-1 text-xs underline text-muted-foreground" onClick={() => void forceRefreshCms.tours()}>
                    {lang === "pt" ? "Tentar novamente" : lang === "es" ? "Intentar de nuevo" : lang === "fr" ? "Réessayer" : lang === "it" ? "Riprova" : "Try again"}
                  </button>
                )}
                {isPackage && (
                  <div className="text-[10px] text-amber-200/80 italic mt-1">
                    ✦ {lang === "pt" ? "Combo promocional · cupons não se aplicam" : "Promo combo · coupons not applicable"}
                  </div>
                )}
              </div>
              {eligible && !effectiveCoupon && !adminOn && isWelcomeCouponEnabled() && (
                <button
                  type="button"
                  onClick={requestWelcomeCoupon}
                  className="rgb-border w-full block"
                >
                  <span className="flex items-center gap-1.5 rounded-[0.55rem] bg-gradient-to-r from-turquoise to-turquoise-glow text-night font-bold text-xs px-3 py-2">
                    <Tag className="h-3.5 w-3.5" />
                    {savedPromoAvailable ? couponText.useSaved : couponText.obtain}
                  </span>
                </button>
              )}
            </div>

            {eligible ? (
              <div className="flex gap-2">
                <Input
                  value={effectiveCoupon ? effectiveCoupon.code : manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  disabled={!!effectiveCoupon}
                  placeholder={couponText.placeholder}
                  className={`${fieldClass} h-10 text-sm uppercase tracking-wider`}
                />
                {!effectiveCoupon && (
                  <Button
                    type="button"
                    onClick={tryApplyManual}
                    className="h-10 bg-turquoise/20 border border-turquoise/40 text-foreground hover:bg-turquoise/30"
                  >
                    {couponText.apply}
                  </Button>
                )}
                {effectiveCoupon && (
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={lang === "pt" ? "Remover cupom" : lang === "es" ? "Quitar cupón" : lang === "fr" ? "Retirer le coupon" : lang === "it" ? "Rimuovi coupon" : "Remove coupon"}
                    onClick={() => { setAppliedCoupon(null); setAppliedSpecial(null); setAppliedAdmin(null); setManualCode(""); }}
                    className="h-10 px-3 text-emerald-300 hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-amber-200/80 italic">
                {ineligibleMsg}
              </p>
            )}
          </div>
        )}

        <div className="space-y-5" key={shake}>
          <Field label={t.passengers} error={errors.pax} errorMsg={requiredMsg}>
            <Input value={pax} onChange={(e) => { setPax(e.target.value); clearErr("pax"); }} type="number" min={1} max={100} step={1} className={fieldClass} />
            <p className="text-[11px] text-foreground/60 italic">{t.adultNote}</p>
          </Field>

          {Array.from({ length: passengerCount }, (_, i) => (
            <div key={i} className={i === 0 ? "space-y-3 rounded-xl border border-turquoise/40 p-3" : "space-y-3"}>
              <Field label={i === 0 ? passengerLabels[0] : `${passengerLabels[1]} ${i+1}`} error={errors[i === 0 ? "name" : `adult${i}`]} errorMsg={requiredMsg}>
                <Input value={i === 0 ? name : adultDetails[i]?.name ?? ""} onChange={e => { if (i === 0) setName(e.target.value); else updateAdult(i, "name", e.target.value); clearErr(i === 0 ? "name" : `adult${i}`); }} className={fieldClass} />
              </Field>
              {diving && <div className="grid grid-cols-2 gap-3">
                <Field label={passengerLabels[3]} error={errors[`clothing${i}`]} errorMsg={requiredMsg}>
                  <Input placeholder="P / M / G / GG" value={adultDetails[i]?.clothing ?? ""} onChange={e => { updateAdult(i, "clothing", e.target.value); clearErr(`clothing${i}`); }} className={fieldClass} />
                </Field>
                <Field label={passengerLabels[4]} error={errors[`shoe${i}`]} errorMsg={requiredMsg}>
                  <Input placeholder="40" value={adultDetails[i]?.shoe ?? ""} onChange={e => { updateAdult(i, "shoe", e.target.value); clearErr(`shoe${i}`); }} className={fieldClass} />
                </Field>
              </div>}
            </div>
          ))}

          {requireCpf && (
            <Field label={t.cpfResponsible} error={errors.cpf} errorMsg={requiredMsg}>
              <Input
                value={cpf}
                onChange={(e) => { setCpf(e.target.value); clearErr("cpf"); }}
                placeholder="000.000.000-00"
                className={fieldClass}
              />
            </Field>
          )}

          <Field label={t.phone} error={errors.phone} errorMsg={requiredMsg}>
            <PhoneInput value={phone} onChange={(v) => { setPhone(v); if (v.number) clearErr("phone"); }} inputClassName={fieldClass} />
          </Field>
          <Field label={t.tourDate} error={errors.date} errorMsg={requiredMsg}>
            <TourDatePicker
              lang={lang}
              value={date}
              onChange={(d) => { setDate(d); if (d) { clearErr("date"); onAvailabilityDateChange?.(localDateKey(d)); } }}
              error={errors.date}
              showCruiseDates={cruiseCalendarLinkVisible}
            />
          </Field>
          {tourKey && isCountedTour(tourKey) && <>
            {date && <TourAvailability tourKey={tourKey} date={localDateKey(date)} lang={lang} />}
            <p className="text-xs text-muted-foreground">{availabilityCopy[lang].confirmation}</p>
          </>}
          {cruiseCalendarLinkVisible && (
            <a href={CRUISE_CALENDAR_PATH} target="_blank" rel="noopener noreferrer" className="-mt-3 inline-flex items-center gap-1 text-xs font-semibold text-turquoise underline underline-offset-2 hover:text-turquoise-glow">
              <ExternalLink className="h-3 w-3" /> {CRUISE_CALENDAR_LINK[lang]}
            </a>
          )}
          {cruiseFeeActive && (
            <div role="status" className="-mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm leading-relaxed text-amber-100">
              {CRUISE_FEE_BOOKING_NOTICE[lang](cruiseFeePerPerson)}
            </div>
          )}

          {requirePousada && (
            <>
              <Field label={t.pousadaName} error={errors.pousada} errorMsg={requiredMsg}>
                <Input value={pousada} onChange={(e) => { setPousada(e.target.value); clearErr("pousada"); }} className={fieldClass} />
              </Field>
              <Field label={t.roomNumber} error={errors.room} errorMsg={requiredMsg}>
                <Input value={room} onChange={(e) => { setRoom(e.target.value); clearErr("room"); }} className={fieldClass} />
              </Field>
              <Field label={t.pousadaAddress} error={errors.address} errorMsg={requiredMsg}>
                <Input value={address} onChange={(e) => { setAddress(e.target.value); clearErr("address"); }} className={fieldClass} />
              </Field>
            </>
          )}

          {!adultsOnly && (
            <>
              <Field label={t.hasChildren} error={errors.hasKids} errorMsg={requiredMsg}>
                <RadioGroup
                  value={hasKids}
                  onValueChange={(v) => { setHasKids(v as "yes" | "no"); clearErr("hasKids"); }}
                  className="flex gap-3"
                >
                  {(["yes", "no"] as const).map((v) => (
                    <label
                      key={v}
                      className={`flex-1 cursor-pointer rounded-xl border-2 p-3 text-center transition-all ${
                        hasKids === v
                          ? "border-turquoise bg-turquoise/10 text-turquoise"
                          : "border-border bg-card/40 hover:border-turquoise/50"
                      }`}
                    >
                      <RadioGroupItem value={v} className="sr-only" />
                      {v === "yes" ? t.yes : t.no}
                    </label>
                  ))}
                </RadioGroup>
              </Field>

              {hasKids === "yes" && (
                <div className="space-y-5 rounded-2xl border border-turquoise/25 bg-card/40 p-4 animate-in fade-in slide-in-from-top-2 duration-300">
                  <Field label={t.childrenCount} error={errors.kidsCount} errorMsg={requiredMsg}>
                    <Input
                      type="number" min={1} max={8}
                      value={kidsCount}
                      onChange={(e) => { setKidsCount(e.target.value); clearErr("kidsCount"); }}
                      className={fieldClass}
                    />
                  </Field>
                  {Array.from({ length: kidsN }).map((_, i) => {
                    const badge = ageBadge(ages[i] || "");
                    return (
                      <div key={i} className="space-y-3">
                      <Field label={`${passengerLabels[2]} ${i+1}`} error={errors[`childName${i}`]} errorMsg={requiredMsg}>
                        <Input value={childNames[i] ?? ""} onChange={e => { const value = e.target.value; setChildNames(old => { const next = [...old]; next[i] = value; return next; }); clearErr(`childName${i}`); }} className={fieldClass} />
                      </Field>
                      <Field label={t.childAge(i + 1)} error={errors[`age${i}`]} errorMsg={requiredMsg}>
                        <Input
                          type="number" min={0} max={17} step={1}
                          value={ages[i] || ""}
                          onChange={(e) => { setAge(i, e.target.value); clearErr(`age${i}`); }}
                          className={fieldClass}
                        />
                        {badge && <p className={`mt-2 text-sm font-semibold ${badge.cls}`}>{badge.text}</p>}
                        {cruiseFeeActive && Number.parseInt(ages[i] || "", 10) >= 5 && (
                          <p className="mt-2 text-xs leading-relaxed text-amber-200/90">{CRUISE_CHILD_FEE_NOTICE[lang](cruiseFeePerPerson)}</p>
                        )}
                      </Field>
                      </div>
                    );
                  })}
                  {kidsN > 0 && (
                    <div className="text-sm text-muted-foreground border-t border-border/50 pt-3">
                      {t.freePassengers}: <span className="font-semibold text-turquoise">{freeCount}</span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <Field label={t.payment} error={errors.payment} errorMsg={requiredMsg}>
            <PaymentMethodCards
              lang={lang}
              payment={payment as PaymentMethod | ""}
              onChange={(method) => { setPayment(method); clearErr("payment"); }}
              cashPixUnitPrice={priceInfo?.unitPriceCashPix ?? null}
              cashPixTotal={priceInfo?.cashPixTotal ?? null}
              cardTotal={priceInfo?.cardTotal ?? null}
              fromPrice={!!priceInfo?.meta.from}
            />
          </Field>

          {priceInfo && payment && (
            <section aria-live="polite" className="space-y-2 rounded-2xl border border-turquoise/25 bg-gradient-to-br from-[#102b3b] to-[#091d2a] p-4 text-sm xl:hidden">
              <h2 className="mb-3 text-[10px] font-extrabold uppercase tracking-[.15em] text-turquoise-glow">{BOOKING_COPY[lang].summaryTitle}</h2>
              {livePriceRows.map((row, index) => (
                <div key={`${row.label}-${index}`} className={`flex items-start justify-between gap-4 ${row.total ? "mt-3 border-t border-turquoise/30 pt-3 text-base font-extrabold text-turquoise-glow" : "text-foreground/85"}`}>
                  <span>{row.label}</span><span className="shrink-0 text-right">{row.value}</span>
                </div>
              ))}
            </section>
          )}

          {termsRequired && <BookingTermsConsent checked={termsAccepted} onChange={(checked) => { setTermsAccepted(checked); clearErr("terms"); }} error={errors.terms} lang={lang} disabled={savingReservation} />}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={savingReservation || (!!tourKey && priceStatus !== "ready")}
            className="rgb-border w-full block disabled:cursor-wait disabled:opacity-70"
          >
            <span className="flex items-center justify-center w-full h-[calc(3.5rem-4px)] rounded-[0.65rem] bg-gradient-to-r from-turquoise to-turquoise-glow text-night font-bold text-base">
              {savingReservation ? "Salvando reserva…" : t.generate}
            </span>
          </button>
        </div>
        </div>

        <aside aria-label={BOOKING_COPY[lang].summaryTitle} className="hidden xl:sticky xl:top-5 xl:block">
          <section aria-live="polite" className="overflow-hidden rounded-3xl border border-turquoise/20 bg-gradient-to-br from-[#102b3b] via-[#0b1f2d] to-[#071722] shadow-[0_22px_55px_rgba(0,0,0,.3)]">
            <header className="border-b border-white/10 bg-[#0c2533]/75 px-5 py-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-turquoise-glow">{BOOKING_COPY[lang].summaryTitle}</p>
              <h2 className="mt-1 text-lg font-bold text-foreground">{title}</h2>
            </header>
            <div className="flex items-center gap-3 border-b border-white/[0.08] px-5 py-4">
              <img src={backgroundImage} alt="" className="h-14 w-20 shrink-0 rounded-xl object-cover" />
              <div className="min-w-0 space-y-1 text-xs">
                <p className="truncate text-foreground"><span className="text-muted-foreground">{t.tourDate}: </span>{date ? date.toLocaleDateString(lang === "pt" ? "pt-BR" : lang === "es" ? "es-ES" : lang === "fr" ? "fr-FR" : lang === "it" ? "it-IT" : "en-GB") : t.pickDate}</p>
                <p className="text-foreground"><span className="text-muted-foreground">{t.passengers}: </span>{pax || "—"}</p>
                {kidsN > 0 && <p className="text-foreground"><span className="text-muted-foreground">{t.sumChildren}: </span>{kidsN}</p>}
                <p className="text-foreground"><span className="text-muted-foreground">{t.payment}: </span>{payment ? paymentLabel(payment as PaymentMethod) : "—"}</p>
              </div>
            </div>
            <div className="space-y-3 px-5 py-4">
              {livePriceRows.length > 0 ? livePriceRows.map((row, index) => (
                <div key={`${row.label}-${index}`} className={`flex items-start justify-between gap-4 text-sm ${row.total ? "mt-4 border-t border-turquoise/30 pt-4 text-base font-extrabold text-turquoise-glow" : "text-foreground/85"}`}>
                  <span className="leading-relaxed">{row.label}</span><span className="shrink-0 text-right font-semibold">{row.value}</span>
                </div>
              )) : (
                <p className="text-sm leading-relaxed text-muted-foreground">{BOOKING_COPY[lang].summaryEmpty}</p>
              )}
            </div>
            {cruiseFeeActive && (
              <p className="mx-5 mb-5 rounded-xl border border-amber-300/30 bg-amber-300/10 p-3 text-xs leading-relaxed text-amber-100">
                {CRUISE_FEE_BOOKING_NOTICE[lang](cruiseFeePerPerson)}
              </p>
            )}
          </section>
        </aside>
        </div>
      </PageShell>
      </div>
    </>
  );
};

const Field = ({ label, children, error, errorMsg }: { label: string; children: React.ReactNode; error?: boolean; errorMsg?: string }) => (
  <div className={`interactive-field space-y-2 ${error ? "field-error field-error-shake" : ""}`}>
    <Label className="text-foreground font-semibold drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">{label}</Label>
    {children}
    {error && errorMsg && <p className="text-xs text-rose-400 mt-1">{errorMsg}</p>}
  </div>
);
