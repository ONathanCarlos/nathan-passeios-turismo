import { getCachedModal, getCachedTour } from "./cmsCache";
import type { Lang } from "./i18n";

export const QR20_KEY = "qr20";
export const QR20_PERCENT = 20;
export const QR20_TOURS = {
  escuna: "Escuna",
  arraial: "Arraial do Cabo",
  buggy: "Buggy",
  cabofrio: "Cabo Frio",
  jardineira: "Jardineira",
  catamara: "Catamarã",
  mergulho: "Mergulho",
  lancha: "Lancha",
} as const;

export type Qr20Tour = keyof typeof QR20_TOURS;
type CampaignRow = { ativo: boolean; percentual: number; regra?: unknown };
type TablePrices = Partial<Record<Qr20Tour, number>>;
const validPrice = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)
  && value >= 0.01 && Number.isSafeInteger(Math.round(value * 100));

/** Comparison is between public cash/Pix fares for the same tour, before fees. */
export const quoteQr20 = (tablePrice: unknown, conventional: unknown) => {
  if (!validPrice(tablePrice) || !validPrice(conventional)) return null;
  const tableCents = Math.round(tablePrice * 100);
  const conventionalCents = Math.round(conventional * 100);
  const finalCents = Math.round(tableCents * 0.8);
  if (tableCents < conventionalCents || finalCents >= conventionalCents) return null;
  return { tablePrice: tableCents / 100, finalPrice: finalCents / 100 };
};

export const readQr20Campaign = (row?: CampaignRow | null) => {
  const rule = row?.regra;
  const keys = rule && typeof rule === "object" && "tourKeys" in rule ? rule.tourKeys : null;
  const prices = rule && typeof rule === "object" && "tablePrices" in rule ? rule.tablePrices : null;
  const tablePrices: TablePrices = {};
  const tourKeys = (Object.keys(QR20_TOURS) as Qr20Tour[]).filter((key) => {
    const price = prices && typeof prices === "object" && Object.prototype.hasOwnProperty.call(prices, key)
      ? (prices as Record<string, unknown>)[key] : undefined;
    if (validPrice(price)) tablePrices[key] = Math.round(price * 100) / 100;
    return Array.isArray(keys) && keys.includes(key);
  });
  return {
    enabled: row?.ativo === true && row.percentual === QR20_PERCENT && tourKeys.length > 0,
    percent: QR20_PERCENT,
    tourKeys,
    tablePrices,
  };
};

export const getQr20Campaign = () => {
  const config = readQr20Campaign(getCachedModal(QR20_KEY));
  const tourKeys = config.tourKeys.filter((key) => {
    const tour = getCachedTour(key);
    return tour?.ativo === true && !!quoteQr20(config.tablePrices[key], tour.preco);
  });
  return { ...config, enabled: config.enabled && tourKeys.length > 0, tourKeys };
};

export const getQr20ModalCopy = (lang: Lang) => {
  const row = getCachedModal(QR20_KEY);
  return {
    title: row?.[`titulo_${lang}`]?.trim() || row?.titulo_pt?.trim(),
    message: row?.[`mensagem_${lang}`]?.trim() || row?.mensagem_pt?.trim(),
  };
};

export const QR20_TERMS = {
  pt: "20% sobre o preço cheio de tabela nos passeios participantes. Não cumulativo com outras promoções. Taxas à parte.",
  es: "20% sobre el precio de lista de las excursiones participantes. No acumulable con otras promociones. Tasas aparte.",
  en: "20% off the full list price of participating tours. Cannot be combined with other offers. Fees are separate.",
  fr: "20 % sur le plein tarif des excursions participantes. Non cumulable avec d’autres offres. Frais en sus.",
  it: "20% sul prezzo di listino delle escursioni aderenti. Non cumulabile con altre promozioni. Costi aggiuntivi a parte.",
};
