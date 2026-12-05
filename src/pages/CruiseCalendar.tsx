import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { Lang, loadLang } from "@/lib/i18n";
import { CRUISE_CALENDAR_PDF } from "@/lib/cruiseEmbarkation";

const TEXT: Record<Lang, {
  back: string;
  title: string;
  subtitle: string;
  source: string;
  sourceDate: string;
  openPdf: string;
  downloadPdf: string;
  feeNote: string;
  scheduleNote: string;
  page: string;
}> = {
  pt: {
    back: "Voltar ao site",
    title: "Calendário de escalas de cruzeiros 2026–2027",
    subtitle: "Documento da Secretaria Municipal de Turismo e Desenvolvimento Econômico de Búzios.",
    source: "A versão abaixo preserva visualmente as páginas do documento recebido e foi otimizada para carregar mais rápido no celular.",
    sourceDate: "Atualização indicada no documento: 8 de outubro de 2026.",
    openPdf: "Abrir PDF em nova guia",
    downloadPdf: "Baixar PDF",
    feeNote: "A taxa de embarque em píer privado só se aplica quando há escala de cruzeiro no Píer Central: R$ 5 na escuna e R$ 10 no catamarã, por pessoa a partir de 5 anos. Escalas apenas no Porto Veleiro não geram essa taxa.",
    scheduleNote: "Este PDF é uma referência histórica. A escala de 2 de janeiro de 2027 foi cancelada pela Corazul, e outras escalas podem mudar. Consulte a data na reserva para ver a regra aplicada.",
    page: "Página",
  },
  es: {
    back: "Volver al sitio",
    title: "Calendario de escalas de cruceros 2026–2027",
    subtitle: "Documento de la Secretaría Municipal de Turismo y Desarrollo Económico de Búzios.",
    source: "La versión siguiente conserva visualmente las páginas del documento recibido y fue optimizada para cargar más rápido en el móvil.",
    sourceDate: "Actualización indicada en el documento: 8 de octubre de 2026.",
    openPdf: "Abrir PDF en otra pestaña",
    downloadPdf: "Descargar PDF",
    feeNote: "La tasa de embarque en muelle privado solo se aplica si hay una escala de crucero en el Píer Central: R$ 5 en la goleta y R$ 10 en el catamarán, por persona a partir de 5 años. Las escalas únicamente en Porto Veleiro no generan esa tasa.",
    scheduleNote: "Este PDF es una referencia histórica. Corazul canceló la escala del 2 de enero de 2027 y otras escalas pueden cambiar. Consulta la fecha en la reserva para ver la regla que se aplica.",
    page: "Página",
  },
  en: {
    back: "Back to the site",
    title: "Cruise-call calendar 2026–2027",
    subtitle: "Document from the Municipal Department of Tourism and Economic Development of Búzios.",
    source: "The version below preserves the pages visually and has been optimized to load faster on mobile.",
    sourceDate: "Update date shown in the document: October 8, 2026.",
    openPdf: "Open PDF in a new tab",
    downloadPdf: "Download PDF",
    feeNote: "The private-pier boarding fee only applies when a cruise ship calls at Píer Central: R$5 for the schooner and R$10 for the catamaran, per person aged 5 or over. Calls only at Porto Veleiro do not trigger this fee.",
    scheduleNote: "This PDF is a historical reference. Corazul cancelled the January 2, 2027 call, and other calls may change. Check your date in the booking form to see the rule that applies.",
    page: "Page",
  },
  fr: {
    back: "Retour au site",
    title: "Calendrier des escales de croisière 2026–2027",
    subtitle: "Document du Secrétariat municipal du tourisme et du développement économique de Búzios.",
    source: "La version ci-dessous conserve visuellement les pages du document reçu et a été optimisée pour un chargement plus rapide sur mobile.",
    sourceDate: "Mise à jour indiquée dans le document : 8 octobre 2026.",
    openPdf: "Ouvrir le PDF dans un nouvel onglet",
    downloadPdf: "Télécharger le PDF",
    feeNote: "Le supplément d’embarquement dans un embarcadère privé ne s’applique que lorsqu’un navire de croisière fait escale au Píer Central : 5 R$ pour la goélette et 10 R$ pour le catamaran par personne dès 5 ans. Les escales uniquement à Porto Veleiro n’entraînent pas ce supplément.",
    scheduleNote: "Ce PDF est une référence historique. Corazul a annulé l’escale du 2 janvier 2027 et d’autres escales peuvent changer. Consultez la date dans le formulaire de réservation pour connaître la règle applicable.",
    page: "Page",
  },
  it: {
    back: "Torna al sito",
    title: "Calendario degli scali delle crociere 2026–2027",
    subtitle: "Documento della Segreteria Municipale del Turismo e dello Sviluppo Economico di Búzios.",
    source: "La versione seguente conserva visivamente le pagine del documento ricevuto ed è stata ottimizzata per caricarsi più rapidamente sul cellulare.",
    sourceDate: "Data di aggiornamento indicata nel documento: 8 ottobre 2026.",
    openPdf: "Apri il PDF in una nuova scheda",
    downloadPdf: "Scarica il PDF",
    feeNote: "La tassa d’imbarco al molo privato si applica solo quando una nave da crociera fa scalo al Píer Central: R$ 5 per la goletta e R$ 10 per il catamarano, a persona dai 5 anni. Gli scali solo a Porto Veleiro non comportano questa tassa.",
    scheduleNote: "Questo PDF è un riferimento storico. Corazul ha cancellato lo scalo del 2 gennaio 2027 e altri scali possono cambiare. Controlla la data nel modulo di prenotazione per conoscere la regola applicata.",
    page: "Pagina",
  },
};

const PAGE_IMAGES = Array.from({ length: 8 }, (_, index) =>
  `/docs/calendario-cruzeiros-2026-2027/page-${index + 1}.jpg`,
);

const CruiseCalendar = () => {
  const lang = loadLang();
  const text = TEXT[lang];

  return (
    <main className="relative min-h-screen overflow-hidden px-4 pb-12 pt-6 sm:pt-10">
      <div aria-hidden="true" className="ocean-static-bg pointer-events-none fixed inset-0 z-0" />
      <div className="relative z-10 mx-auto max-w-4xl">
        <Link
          to="/passeios"
          className="mb-6 inline-flex items-center gap-2 rounded-full border border-turquoise/40 bg-night/70 px-4 py-2 text-sm font-semibold text-foreground hover:border-turquoise/70"
        >
          <ArrowLeft className="h-4 w-4" /> {text.back}
        </Link>

        <header className="mb-5 rounded-2xl border border-turquoise/25 bg-night/75 p-5 shadow-xl backdrop-blur">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-turquoise">Ônix Turismo · Búzios</p>
          <h1 className="mt-2 text-2xl font-extrabold leading-tight text-foreground sm:text-3xl">{text.title}</h1>
          <p className="mt-3 text-sm text-foreground/85">{text.subtitle}</p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text.source}</p>
          <p className="mt-1 text-xs text-muted-foreground">{text.sourceDate}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a href={CRUISE_CALENDAR_PDF} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-turquoise px-4 py-2 text-sm font-bold text-night hover:opacity-90">
              <ExternalLink className="h-4 w-4" /> {text.openPdf}
            </a>
            <a href={CRUISE_CALENDAR_PDF} download className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-turquoise/40 px-4 py-2 text-sm font-semibold text-foreground hover:bg-turquoise/10">
              <Download className="h-4 w-4" /> {text.downloadPdf}
            </a>
          </div>
        </header>

        <aside className="mb-5 rounded-xl border border-amber-300/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-100">
          <p>{text.feeNote}</p>
          <p className="mt-2 text-amber-100/80">{text.scheduleNote}</p>
        </aside>

        <section aria-label={text.title} className="space-y-4">
          {PAGE_IMAGES.map((src, index) => (
            <a key={src} href={src} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-white/15 bg-white shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-turquoise">
              <img
                src={src}
                alt={`${text.page} ${index + 1} — ${text.title}`}
                loading={index < 2 ? "eager" : "lazy"}
                decoding="async"
                className="h-auto w-full"
              />
            </a>
          ))}
        </section>
      </div>
    </main>
  );
};

export default CruiseCalendar;
