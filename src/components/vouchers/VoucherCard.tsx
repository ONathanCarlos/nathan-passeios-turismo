import { forwardRef, useState, useSyncExternalStore } from "react";
import logo from "@/assets/onyx-turismo-buzios-logo.jpg.asset.json";
import { bookingWhatsApp, BRAND_NAME } from "@/lib/brand";
import { getCachedConfig, getCachedTour, subscribeCmsCache } from "@/lib/cmsCache";
import type { PublicVoucher, IssuedVoucherItem } from "@/lib/db";
import type { Lang } from "@/lib/i18n";
import { CABIN_ADDRESS, CABIN_CHECK_IN_DEADLINE, CABIN_ROUTE_URL, hasCabinCheckIn } from "@/lib/onixGoogle";
import { cmsTourPhotos } from "@/lib/tourMedia";
import { getTour, isTourKey } from "@/lib/tours";
import { VOUCHER_COPY } from "@/lib/vouchers";
import { voucherDepartureTime } from "@/lib/voucherDeparture";
import { voucherPaymentDisplay } from "@/lib/voucherPaymentDisplay";
import "./voucher-card.css";

interface Props {
  voucher: PublicVoucher;
  item: IssuedVoucherItem;
  lang: Lang;
}

const LOCALE: Record<Lang, string> = { pt: "pt-BR", es: "es-ES", en: "en-GB", fr: "fr-FR", it: "it-IT" };
const LABELS = {
  pt: ["Onde fazer o check-in", "Até", "Confirme o horário de saída com a Ônix.", "Abrir ponto de encontro", "Operação: Interbúzios Turismo e Viagens", "Falar com a Ônix"],
  es: ["Dónde registrarse", "Hasta", "Confirma la hora de salida con Ônix.", "Abrir punto de encuentro", "Operación: Interbúzios Turismo e Viagens", "Contactar con Ônix"],
  en: ["Where to check in", "By", "Confirm your departure time with Ônix.", "Open meeting point", "Operated by Interbúzios Turismo e Viagens", "Contact Ônix"],
  fr: ["Où s’enregistrer", "Avant", "Confirmez l’heure de départ avec Ônix.", "Ouvrir le point de rendez-vous", "Excursion opérée par Interbúzios Turismo e Viagens", "Contacter Ônix"],
  it: ["Dove fare il check-in", "Entro le", "Conferma l’orario di partenza con Ônix.", "Apri il punto d’incontro", "Operato da Interbúzios Turismo e Viagens", "Contatta Ônix"],
} satisfies Record<Lang, string[]>;

const dateText = (value: string | null, lang: Lang) => {
  const day = value?.slice(0, 10);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return value || "—";
  const date = new Date(day + "T12:00:00Z");
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat(
    LOCALE[lang], { dateStyle: "long", timeZone: "UTC" },
  ).format(date);
};

export const voucherCover = (key: string, lang: Lang) => {
  if (isTourKey(key)) return getTour(key, lang).images?.[0] ?? "";
  const tour = getCachedTour(key);
  return cmsTourPhotos(tour?.imagem_url, tour?.gallery_imagens)[0] ?? "";
};

export const VoucherCard = forwardRef<HTMLDivElement, Props>(({ voucher, item, lang }, ref) => {
  // Use the latest catalog image, not the issuance snapshot or a fixed poster.
  const cover = useSyncExternalStore(subscribeCmsCache, () => voucherCover(item.tour_key, lang));
  const number = useSyncExternalStore(subscribeCmsCache, () => bookingWhatsApp(getCachedConfig("whatsapp")));
  const [failedCover, setFailedCover] = useState<string>();
  const [logoFailed, setLogoFailed] = useState(false);
  const copy = VOUCHER_COPY[lang];
  const payment = voucherPaymentDisplay(voucher.payment_status, lang);
  const [cabin, until, departure, map, operator, contact] = LABELS[lang];
  const isEscuna = item.tour_key === "escuna";
  const departureTime = voucherDepartureTime(item.departure_at);
  // A purchased departure does not inherit the legacy afternoon/morning
  // meeting instructions. Show a cabin deadline only when its slot has one.
  const showCabin = !departureTime && hasCabinCheckIn(item.tour_key);
  const fields = [
    ["date", copy.date, dateText(item.date || voucher.travel_date, lang)],
    ["people", copy.people, `${voucher.total_people} ${copy.peopleUnit}`],
    ["passenger", copy.passenger, voucher.passenger_name],
    ["schedule", copy.time, departureTime || (isEscuna ? copy.toConfirm : item.schedule || copy.toConfirm)],
  ];

  return (
    <div ref={ref} className="onix-voucher-card" data-voucher-tour={item.tour_key}>
      <header className="onix-voucher-brand">
        <img src={logoFailed ? "/onyx-favicon.png" : logo.url} alt="" width={48} height={48} onError={() => setLogoFailed(true)} />
        <div><strong>{BRAND_NAME}</strong><p>{copy.digital}</p></div>
      </header>
      {cover && failedCover !== cover ? (
        <img key={cover} data-voucher-cover className="onix-voucher-cover" src={cover} alt={item.name}
          referrerPolicy="no-referrer" onError={() => setFailedCover(cover)} />
      ) : <div className="onix-voucher-cover onix-voucher-no-photo" aria-hidden="true" />}
      <div className="onix-voucher-body">
        <p className="onix-voucher-kicker">{copy.reservationVoucher}</p>
        <h2>{item.name}</h2>
        {isEscuna && <p className="onix-voucher-muted">{operator}</p>}
        {payment && (
          <p role="status" className="onix-voucher-payment" data-payment-state={payment.status}>{payment.label}</p>
        )}
        <dl className="onix-voucher-code">
          <div><dt>{copy.reservationCode}</dt><dd>{voucher.reservation_code}</dd></div>
          <div><dt>{copy.itemCode}</dt><dd>{item.code}</dd></div>
        </dl>
        <dl className="onix-voucher-fields">
          {fields.map(([key, label, value]) => (
            <div key={key}><dt>{label}</dt><dd data-voucher-value={key}>{value}</dd></div>
          ))}
        </dl>
        {showCabin && (
          <div className="onix-voucher-meeting">
            <h3>{cabin}</h3>
            <p>{CABIN_ADDRESS}{isEscuna ? ` · ${until} ${CABIN_CHECK_IN_DEADLINE}` : ""}</p>
            {isEscuna && <p className="onix-voucher-muted">{departure}</p>}
          </div>
        )}
        <div className="onix-voucher-links">
          {showCabin && <a href={CABIN_ROUTE_URL} target="_blank" rel="noreferrer">{map}</a>}
          <a href={`/passeios/${encodeURIComponent(item.tour_key)}`} target="_blank" rel="noreferrer">{copy.tourDetails}</a>
          <a href={`https://wa.me/${number}`} target="_blank" rel="noreferrer">{contact}</a>
        </div>
        <p className="onix-voucher-muted onix-voucher-note">{payment?.note ?? copy.bookingNotice}</p>
      </div>
    </div>
  );
});

VoucherCard.displayName = "VoucherCard";
