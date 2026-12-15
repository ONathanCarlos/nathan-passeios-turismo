import { MapPin } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { CABIN_ADDRESS, CABIN_CHECK_IN_DEADLINE, CABIN_ROUTE_URL } from "@/lib/onixGoogle";

const COPY: Record<Lang, { action: string; deadline: string; note: string }> = {
  pt: { action: "Como chegar à Cabine 03", deadline: "Check-in até", note: "Este é o ponto de check-in, não o local de embarque." },
  es: { action: "Cómo llegar a la Cabine 03", deadline: "Registro hasta las", note: "Este es el punto de registro, no el lugar de embarque." },
  en: { action: "Directions to Cabine 03", deadline: "Check in by", note: "This is the check-in point, not the boarding location." },
  fr: { action: "Itinéraire vers la Cabine 03", deadline: "Enregistrement jusqu’à", note: "C’est le point d’enregistrement, pas le lieu d’embarquement." },
  it: { action: "Come arrivare alla Cabine 03", deadline: "Check-in entro le", note: "Questo è il punto di check-in, non il luogo di imbarco." },
};

export function CabinRoute({ lang, booking = false, tourNames = [] }: { lang: Lang; booking?: boolean; tourNames?: string[] }) {
  const copy = COPY[lang];
  return (
    <div className="space-y-2 rounded-xl border border-turquoise/25 bg-turquoise/5 px-4 py-3 text-sm">
      {booking && tourNames.length > 0 && <p className="font-semibold text-foreground">{tourNames.join(" · ")}</p>}
      {booking && <p className="font-semibold text-foreground">{copy.deadline} {CABIN_CHECK_IN_DEADLINE} · Nathan / Mary</p>}
      <p className="text-foreground">{CABIN_ADDRESS}</p>
      {booking && <p className="text-xs text-muted-foreground">{copy.note}</p>}
      <a href={CABIN_ROUTE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-turquoise/40 px-3 py-2 font-semibold text-turquoise-glow transition-colors hover:bg-turquoise/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-turquoise">
        <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
        {copy.action}
      </a>
    </div>
  );
}
