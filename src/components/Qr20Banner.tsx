import { Link } from "react-router-dom";
import type { Lang } from "@/lib/i18n";
import { isCmsModaisReady } from "@/lib/cmsCache";
import { getQr20Campaign, QR20_TOURS } from "@/lib/qr20Campaign";

const copy = {
  pt: { label: "Oferta exclusiva pelo QR", select: "Escolha um dos passeios participantes. O desconto é aplicado automaticamente e não acumula com cupons.", inactive: "Esta campanha não está ativa no momento." },
  es: { label: "Oferta exclusiva por QR", select: "Elige una de las excursiones participantes. El descuento se aplica automáticamente y no se acumula con cupones.", inactive: "Esta campaña no está activa en este momento." },
  en: { label: "Exclusive QR offer", select: "Choose a participating tour. Your discount applies automatically and cannot be combined with coupons.", inactive: "This campaign is not currently active." },
  fr: { label: "Offre exclusive par QR", select: "Choisissez une excursion participante. La réduction s’applique automatiquement et ne se cumule pas avec les coupons.", inactive: "Cette campagne n’est pas active actuellement." },
  it: { label: "Offerta esclusiva via QR", select: "Scegli un’escursione aderente. Lo sconto si applica automaticamente e non è cumulabile con i coupon.", inactive: "Questa campagna non è attiva al momento." },
};

export const Qr20Banner = ({ lang, tourNames }: { lang: Lang; tourNames: Record<string, string> }) => {
  if (!isCmsModaisReady()) return null;
  const campaign = getQr20Campaign();
  const text = copy[lang];
  return (
    <section aria-label={text.label} className="mt-5 rounded-2xl border border-amber-400/35 bg-card p-5 sm:p-7">
      {campaign.enabled ? (
        <>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">{text.label}</p>
          <p className="mt-1 text-4xl font-extrabold text-amber-300">{campaign.percent}% OFF</p>
          <p className="mt-2 text-sm text-foreground">{text.select}</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {campaign.tourKeys.map((key) => (
              <li key={key}>
                <Link to={`/passeios/${key}`} className="inline-flex min-h-11 items-center rounded-lg border border-amber-300/40 px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-amber-300/10">
                  {tourNames[key] || QR20_TOURS[key]}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : <p role="status" className="text-sm text-foreground">{text.inactive}</p>}
    </section>
  );
};
