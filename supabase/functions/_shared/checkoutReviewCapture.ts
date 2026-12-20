import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { bindCheckoutSelection, type StoredCheckoutSelection } from "./checkoutSelection.ts";
import { resolveCatalogPurchase, type CatalogTour, type CatalogPackage, type PromoRow } from "./checkoutCatalog.ts";
import { cents } from "./checkoutOrder.ts";

const production = new Set(["https://c--1eaf1cd2-2ebb-4b13-9f25-b9fc97ce7071-prod.lovable.cloud", "https://tznharvftwgjpkqmxleb.supabase.co"]);

export function allowCheckoutReviewCapture(
  env: (key: string) => string | undefined, requestOrigin: string | null,
) {
  try {
    const front = new URL(env("ONIX_CHECKOUT_STAGING_ORIGIN") ?? "");
    const db = new URL(env("SUPABASE_URL") ?? "");
    return env("ONIX_CHECKOUT_ENABLE") === "sandbox-only" &&
      env("ONIX_CHECKOUT_CAPTURE_REVIEW") === "isolated-review-v1" &&
      !!requestOrigin && requestOrigin === front.origin && env("ONIX_CHECKOUT_STAGING_ORIGIN") === front.origin &&
      front.protocol === "https:" && db.protocol === "https:" && db.origin === env("ONIX_CHECKOUT_STAGING_DB") &&
      !production.has(db.origin) && !db.hostname.includes("tznharvftwgjpkqmxleb") &&
      front.hostname !== "onixturismo.lovable.app" &&
      !/(^|\.)(onixturismobuzios|nathanturismo)\.com\.br$/i.test(front.hostname);
  } catch { return false; }
}

type Review = {
  raw: unknown; route: "terms" | "lunch"; reservation: {
    data_viagem: string; passageiros: number | null; cupom_aplicado: string | null; valor_com_desconto: number | null;
  }; people: number; terms?: { tour_keys: string[]; package_key?: string };
};
async function unpack<T>(query: PromiseLike<{data:unknown; error:unknown}>): Promise<T> {
  const {data,error}=await query;
  if (error) throw new Error("review_lookup_unavailable");
  return data as T;
}

// Validate only the shopper's first selection, before writing an immutable
// version. Later checkout must use the persisted version; never use this
// routine to infer selection from a payment/start request.
export async function prepareCheckoutReview(db: SupabaseClient, review: Review): Promise<StoredCheckoutSelection | null> {
  if (!review.raw || typeof review.raw !== "object" || Array.isArray(review.raw)) return null;
  const choice = review.raw as Partial<StoredCheckoutSelection>;
  const keys = review.route === "lunch" ? ["almoco"] : review.terms?.tour_keys ?? [];
  if (choice.packageKey !== (review.terms?.package_key ?? null) || review.reservation.passageiros == null ||
      (review.route === "lunch" && (choice.qrKey !== null || choice.childAges?.length !== 0))) return null;
  const expected=cents(review.reservation.valor_com_desconto);
  if (expected == null || expected < 100) return null;
  const items=keys.map(tour_key=>({tour_key,data_viagem:review.reservation.data_viagem}));
  let verified;
  try {
    verified = bindCheckoutSelection({
      items, reservationDate:review.reservation.data_viagem, adults:review.reservation.passageiros,
      people:review.people, savedCoupon:review.reservation.cupom_aplicado,
      terms:review.route === "lunch" ? null : {tour_keys:keys, context:"reservation"},
      stored:choice, requested:{ages:choice.childAges, packageKey:choice.packageKey, qrKey:choice.qrKey, method:choice.method},
    });
  } catch { return null; }
  const [tours,pack,promo]=await Promise.all([
    unpack<CatalogTour[]>(db.from("tours").select("key,ativo,preco").in("key",keys)),
    verified.packageKey ? unpack<CatalogPackage|null>(db.from("pacotes").select("key,ativo,preco,tour_keys").eq("key",verified.packageKey).maybeSingle()) : null,
    verified.qrKey ? unpack<PromoRow|null>(db.from("modais").select("key,ativo,percentual,regra").eq("key",verified.qrKey).maybeSingle()) : null,
  ]);
  if ((verified.packageKey && !pack) || (verified.qrKey && !promo)) return null;
  try {
    resolveCatalogPurchase({items,tours,package:pack,qr:promo,savedDate:review.reservation.data_viagem,
      savedPeople:review.people,savedAdults:review.reservation.passageiros,savedCoupon:review.reservation.cupom_aplicado,
      ages:verified.ages,method:verified.method,shownCents:expected});
  } catch { return null; }
  return {version:1,date:review.reservation.data_viagem,tourKeys:[...keys],adults:review.reservation.passageiros,
    childAges:verified.ages,packageKey:verified.packageKey,qrKey:verified.qrKey,method:verified.method};
}
