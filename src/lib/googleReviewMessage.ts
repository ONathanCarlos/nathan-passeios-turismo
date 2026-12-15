import type { Lang } from "@/lib/i18n";
import { getFirstName } from "@/lib/firstName";

const ES_DDI = ["1809", "1829", "1849", "502", "503", "504", "505", "506", "507", "591", "593", "595", "598", "34", "51", "52", "53", "54", "56", "57", "58"];
const EN_DDI = ["353", "592", "44", "61", "64"];

// Booking phones already include their country calling code. This is a
// language suggestion, not a determination of the recipient's preference.
export function googleReviewLanguage(digits: string): Lang {
  if (ES_DDI.some((prefix) => digits.startsWith(prefix))) return "es";
  if (EN_DDI.some((prefix) => digits.startsWith(prefix)) || /^1\d{10}$/.test(digits)) return "en";
  if (digits.startsWith("33")) return "fr";
  if (digits.startsWith("39")) return "it";
  return "pt";
}

export function buildGoogleReviewMessage(lang: Lang, reviewUrl: string, customerName?: string | null, tourName?: string | null) {
  const name = getFirstName(customerName, "");
  const tour = tourName?.trim().replace(/\s+/g, " ") || "";
  const suffix = name ? ` ${name}` : "";
  const commaName = name ? `, ${name}` : "";
  const copy: Record<Lang, [string, string, string, string, string]> = {
    pt: [
      `Oi${suffix}! 😊 Aqui é o Nathan, tudo bem?`,
      tour ? `Como foi sua experiência no passeio “${tour}” e com a reserva? 🌊☀️` : "Queria saber como foi sua experiência com a gente! 🌊☀️",
      "Leva só 1 minutinho pra contar o que você achou.",
      "AVALIE AQUI:",
      "Valeu por confiar na gente! ❤️",
    ],
    es: [
      `¡Hola${commaName}! 😊 Soy Nathan, ¿cómo estás?`,
      tour ? `¿Qué tal estuvo el paseo “${tour}”? ¿Cómo fue la experiencia de reservar con nosotros? 🌊☀️` : "¿Cómo fue tu experiencia con nosotros? 🌊☀️",
      "Si tienes un minutito, nos encantaría saber qué te pareció.",
      "DEJA TU RESEÑA AQUÍ:",
      "¡Gracias por confiar en nosotros! ❤️",
    ],
    en: [
      `Hi${commaName}! 😊 Nathan here. How are you?`,
      tour ? `How was your “${tour}” tour, and how was booking with us? 🌊☀️` : "How was your experience with us? 🌊☀️",
      "If you have a minute, we'd love to hear what you thought.",
      "LEAVE A REVIEW HERE:",
      "Thanks for choosing us! ❤️",
    ],
    fr: [
      `Bonjour${suffix} ! 😊 C’est Nathan, comment ça va ?`,
      tour ? `Comment s’est passée l’excursion « ${tour} » ? Et la réservation avec nous ? 🌊☀️` : "Comment s’est passée votre expérience avec nous ? 🌊☀️",
      "Si vous avez une minute, votre avis nous ferait plaisir.",
      "LAISSEZ VOTRE AVIS ICI :",
      "Merci de nous avoir fait confiance ! ❤️",
    ],
    it: [
      `Ciao${suffix}! 😊 Sono Nathan, come va?`,
      tour ? `Com’è andata l’escursione “${tour}”? E come ti sei trovato a prenotare con noi? 🌊☀️` : "Com’è stata la tua esperienza con noi? 🌊☀️",
      "Se hai un minuto, ci farebbe piacere sapere cosa ne pensi.",
      "LASCIA UNA RECENSIONE QUI:",
      "Grazie per averci scelto! ❤️",
    ],
  };
  const [greeting, question, request, action, thanks] = copy[lang];
  return [greeting, question, request, `👉 ${action}\n${reviewUrl}`, thanks].join("\n\n");
}
