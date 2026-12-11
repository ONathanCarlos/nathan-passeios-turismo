import { getCachedModal } from "./cmsCache";

export const QR20_KEY = "qr20";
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
export const isQr20Percent = (percent: number) => Number.isInteger(percent) && percent >= 1 && percent <= 90;

export const readQr20Campaign = (row?: CampaignRow | null) => {
  const rule = row?.regra;
  const keys = rule && typeof rule === "object" && "tourKeys" in rule ? rule.tourKeys : null;
  const tourKeys = (Object.keys(QR20_TOURS) as Qr20Tour[]).filter((key) => Array.isArray(keys) && keys.includes(key));
  const validPercent = row != null && isQr20Percent(row.percentual);
  return {
    enabled: row?.ativo === true && validPercent && tourKeys.length > 0,
    percent: validPercent ? row.percentual : 20,
    tourKeys,
  };
};

export const getQr20Campaign = () => readQr20Campaign(getCachedModal(QR20_KEY));
