import { knownStartRefusal } from "../../supabase/functions/_shared/checkoutStartOutcome";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { paidVoucherTourLine, voucherDepartureTime } from "@/lib/voucherDeparture";
import { BOOKING_WHATSAPP } from "@/lib/brand";
import { fetchPublicVoucher, type PublicVoucher } from "@/lib/db";
import { loadLang, type Lang } from "@/lib/i18n";
import { voucherTokenFromHash, voucherUrl } from "@/lib/vouchers";

const STORAGE = "onix.checkout.sandbox.v1";
export const checkoutStaging = import.meta.env.VITE_ONIX_CHECKOUT_STAGING === "1";
type Session = {requestId: string; proof: string; voucherPath: string};
export type CheckoutReview = Session & { expectedCents: number; method: "pix" | "credit"; ages: number[]; packageKey?: string; qrKey?: string };
type Slot = { id:string; tour_key:string; starts_at:string; remaining:number };
type Order = { state:"pending"|"paid"|"closed"|"payment_review"; method:"pix"|"credit"; totalCents:number;
  instructions:null|{creditUrl?:string;pixCode?:string;pixImage?:string} };
type Data = {ok:boolean;test?:boolean;needed?:string[];slots?:Slot[];checkout?:Order|null};
const COPY = {
  pt:["Pagamento online de teste","Seu e-mail","Escolha o horário de cada passeio","Sem horário com vagas para o grupo. Você ainda pode enviar a pré-reserva.","Gerar pagamento de teste","Aguardando confirmação do pagamento","Abrir checkout de teste","Copiar Pix de teste","Pix copiado","Pagamento aprovado no teste","Pagamento não concluído","Pagamento em análise. Não pague novamente.","Abrir voucher","Enviar a reserva pelo WhatsApp","Consultar de novo","Não foi possível confirmar o status. Consulte de novo antes de tentar outro pagamento.","Selecione um horário","Nenhuma cobrança real será feita."],
  es:["Pago en línea de prueba","Tu correo electrónico","Elige el horario de cada excursión","No hay horario con plazas. Aún puedes enviar la prerreserva.","Generar pago de prueba","Esperando la confirmación del pago","Abrir checkout de prueba","Copiar Pix de prueba","Pix copiado","Pago aprobado en la prueba","Pago no completado","Pago en revisión. No vuelvas a pagar.","Abrir voucher","Enviar la reserva por WhatsApp","Consultar de nuevo","No pudimos verificar el estado. Consulta de nuevo antes de intentar otro pago.","Elige un horario","No se realizará ningún cobro real."],
  en:["Test online payment","Your email","Choose a time for each tour","No time has enough seats. You can still send the booking request.","Generate test payment","Waiting for payment confirmation","Open test checkout","Copy test Pix","Pix copied","Test payment approved","Payment not completed","Payment under review. Do not pay again.","Open voucher","Send booking on WhatsApp","Check again","We could not confirm the status. Check again before trying another payment.","Choose a time","No real charge will be made."],
  fr:["Paiement en ligne de test","Votre e-mail","Choisissez un horaire pour chaque excursion","Pas assez de places. Vous pouvez toujours envoyer votre demande.","Créer le paiement de test","En attente de confirmation du paiement","Ouvrir le paiement de test","Copier le code Pix de test","Code Pix copié","Paiement de test approuvé","Paiement non finalisé","Paiement en vérification. Ne payez pas de nouveau.","Ouvrir le voucher","Envoyer la réservation sur WhatsApp","Vérifier à nouveau","Statut non confirmé. Vérifiez à nouveau avant tout autre paiement.","Choisir un horaire","Aucun prélèvement réel ne sera effectué."],
  it:["Pagamento online di prova","La tua e-mail","Scegli un orario per ogni tour","Non ci sono posti sufficienti. Puoi comunque inviare la richiesta.","Genera pagamento di prova","In attesa della conferma del pagamento","Apri il pagamento di prova","Copia il codice Pix di prova","Codice Pix copiato","Pagamento di prova approvato","Pagamento non completato","Pagamento in verifica. Non pagare di nuovo.","Apri il voucher","Invia la prenotazione su WhatsApp","Controlla di nuovo","Impossibile verificare lo stato. Ricontrolla prima di tentare un altro pagamento.","Scegli un orario","Nessun addebito reale verrà effettuato."],
} satisfies Record<Lang, string[]>;

const REVIEW_REQUIRED: Record<Lang,string> = {
  pt:"Não foi possível iniciar o pagamento. Revise a reserva ou envie a pré-reserva pelo WhatsApp.",
  es:"No se pudo iniciar el pago. Revisa la reserva o envía la prerreserva por WhatsApp.",
  en:"Payment could not start. Review your booking or send your booking request on WhatsApp.",
  fr:"Le paiement n’a pas pu démarrer. Vérifiez la réservation ou envoyez la demande sur WhatsApp.",
  it:"Impossibile iniziare il pagamento. Verifica la prenotazione o invia la richiesta su WhatsApp.",
};

class NotStarted extends Error {
  constructor(readonly reason: "availability"|"review") { super("checkout_not_started"); }
}

async function request(session: Session, action: "options"|"start"|"status", extra = {}) {
  const {data,error} = await supabase.functions.invoke<Data>("onix-checkout",{
    body: {action, requestId:session.requestId,proof:session.proof,...extra},
  });
  if (error || !data?.ok) {
    if (action === "start" && error && "context" in error && error.context instanceof Response) {
      const body = await error.context.clone().json().catch(()=>null);
      const refusal = knownStartRefusal(body,error.context.status);
      if (refusal) throw new NotStarted(refusal);
    }
    throw new Error("checkout_unavailable");
  }
  return data;
}

export function safeCheckoutVoucherPath(link: string): string {
  try {
    const u = new URL(link, window.location.origin);
    if (!["/v","/vouchers"].includes(u.pathname)) return "";
    const token = voucherTokenFromHash(u.hash);
    return token ? voucherUrl(token, "") : "";
  } catch { return ""; }
}

function CheckoutResult({lang,session,initial}: {lang:Lang;session:Session;initial?:Order|null}) {
  const c = COPY[lang];
  const [order,setOrder] = useState(initial ?? null);
  const [failed,setFailed] = useState(false);
  const [copied,setCopied] = useState(false);
  const [voucher,setVoucher] = useState<PublicVoucher|null>(null);
  const inFlight = useRef(false);
  const alive = useRef(true);
  useEffect(()=>{ alive.current=true; return ()=>{alive.current=false;}; },[]);
  const refresh = async () => {
    if (inFlight.current) return;
    inFlight.current=true;
    try {
      const result = await request(session,"status");
      if (alive.current) {setOrder(result.checkout ?? null);setFailed(!result.checkout);}
    } catch { if(alive.current) setFailed(true); }
    finally {inFlight.current=false;}
  };
  useEffect(() => {
    if (order?.state==="paid" || order?.state==="closed" || order?.state==="payment_review") return;
    void refresh();
    const timer = window.setInterval(()=>{if(document.visibilityState==="visible")void refresh();},4500);
    const onFocus = () => {void refresh();};
    window.addEventListener("focus",onFocus);
    window.addEventListener("online",onFocus);
    return ()=>{window.clearInterval(timer); window.removeEventListener("focus",onFocus); window.removeEventListener("online", onFocus);};
  // Credentials stable for this mounted result.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[session.requestId,session.proof,order?.state]);
  const paid = order?.state==="paid";
  useEffect(()=>{
    if (!paid || !session.voucherPath) return;
    let live = true;
    const token = voucherTokenFromHash(new URL(session.voucherPath,window.location.origin).hash);
    if(token)void fetchPublicVoucher(token).then(v=>{if(live)setVoucher(v);});
    return ()=>{live=false;};
  },[paid,session.voucherPath]);
  const amount = order ? new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(order.totalCents/100) : "";
  const shareMessage = voucher?.payment_status === "paid" && paid ? [
    "TESTE Ônix · pagamento aprovado no ambiente de teste",
    `Código: ${voucher.reservation_code}`,
    `Passeio(s): ${voucher.items.map(paidVoucherTourLine).join(" / ")}`,
    `Data: ${voucher.travel_date?.split("-").reverse().join("/") ?? "a confirmar"}`,
    `Passageiros: ${voucher.total_people}`,
    `Forma de pagamento: ${order.method==="pix"?"Pix":"cartão de crédito"}`,
    `Valor de teste: ${amount}`,
    `Voucher: ${new URL(session.voucherPath,window.location.origin).href}`,
    "Nenhuma cobrança ou reserva real foi feita neste teste.",
  ].join("\n") : "";
  const title = order?.state==="paid"?c[9]:order?.state==="closed"?c[10]:order?.state==="payment_review"?c[11]:c[5];
  const instructions = order?.state==="pending" ? order.instructions : null;
  return <section className="mx-auto w-full max-w-lg space-y-4 rounded-2xl border border-turquoise/30 bg-night p-4 sm:p-6">
    <h2 className="text-xl font-bold text-foreground" aria-live="polite">{title}</h2>
    <p className="text-sm text-amber-200">{c[17]}</p>
    {!!amount && <p className="text-lg font-semibold tabular-nums">{amount}</p>}
    {failed && <p role="alert" className="text-sm text-amber-100">{c[15]}</p>}
    {instructions?.creditUrl && /^https:\/\/www\.mercadopago\.com\.br\/checkout\//.test(instructions.creditUrl) && (
      <Button asChild className="w-full bg-turquoise text-night"><a rel="noreferrer" href={instructions.creditUrl}>{c[6]}</a></Button>
    )}
    {instructions?.pixCode && instructions.pixImage && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(instructions.pixImage) && (
      <>
        <img src={"data:image/png;base64,"+instructions.pixImage} alt="QR Pix (teste)" className="mx-auto w-52 max-w-full rounded-lg bg-white p-2" />
        <input aria-label={c[7]} className="w-full rounded-lg border border-white/30 bg-night p-2 text-sm" readOnly value={instructions.pixCode} onFocus={e=>e.target.select()}/>
        <Button type="button" variant="outline" className="w-full" onClick={async()=>{try{await navigator.clipboard.writeText(instructions.pixCode!);setCopied(true);} catch {setCopied(false);}}}>{copied?c[8]:c[7]}</Button>
      </>
    )}
    {order?.state==="paid" && session.voucherPath && <div className="flex flex-col gap-3">
      <Button asChild className="bg-turquoise text-night"><a href={session.voucherPath}>{c[12]}</a></Button>
      {shareMessage && <Button asChild variant="outline"><a target="_blank" rel="noreferrer"
        href={`https://wa.me/${BOOKING_WHATSAPP}?text=${encodeURIComponent(shareMessage)}`}>{c[13]}</a></Button>}
    </div>}
    {order?.state!=="paid" && <Button type="button" variant="ghost" className="w-full" onClick={()=>void refresh()}>{c[14]}</Button>}
  </section>;
}

export function OnlineCheckout({review,lang,onStarted}: {review:CheckoutReview;lang:Lang;onStarted:(result:Order|null)=>void}) {
  const c = COPY[lang];
  const [opts,setOpts] = useState<Data|null>(null);
  const [selected,setSelected] = useState<Record<string,string>>({});
  const [email,setEmail] = useState("");
  const [running,setRunning] = useState(false);
  const [error,setError] = useState(false);
  const [refused,setRefused] = useState(false);
  const [requiresReview,setRequiresReview] = useState(false);
  const startLock = useRef(false);
  const navigate = useNavigate();
  useEffect(()=>{
    let active = true;
    request(review,"options").then(x=>{if(active && x.test===true)setOpts(x);}).catch(()=>{});
    return ()=>{active=false;};
  },[review]);
  if (!opts) return null; // Disabled/unavailable server must not affect the normal booking form.
  const needed = opts.needed ?? [];
  const slots = opts.slots ?? [];
  const missing = needed.some(k=>!slots.some(s=>s.tour_key===k));
  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (startLock.current || requiresReview || missing || needed.some(k=>!selected[k])) return;
    startLock.current=true;
    setRunning(true);
    setError(false);
    setRefused(false);
    const browserSession = JSON.stringify({requestId:review.requestId,proof:review.proof,voucherPath:review.voucherPath});
    try {
      sessionStorage.setItem(STORAGE,browserSession);
    } catch {
      setError(true); setRunning(false); startLock.current=false; return;
    }
    let result: Order|null = null;
    try {
      const data = await request(review,"start",{
        method:review.method,expectedCents:review.expectedCents,ages:review.ages,packageKey:review.packageKey,qrKey:review.qrKey,
        email,slotIds:needed.map(k=>selected[k]),
      });
      result=data.checkout ?? null;
    } catch (failure) {
      if (failure instanceof NotStarted) {
        try { if(sessionStorage.getItem(STORAGE)===browserSession) sessionStorage.removeItem(STORAGE); } catch { /* keep storage errors private */ }
        setRefused(true);
        if (failure.reason==="availability") {
          setSelected({});
          try {
            const refreshed=await request(review,"options");
            if(refreshed.test===true) setOpts(refreshed);
            else setRequiresReview(true);
          } catch { setRequiresReview(true); }
        } else setRequiresReview(true);
        setRunning(false); startLock.current=false;
        return;
      }
      // The request may have created an order. Show status, not another pay button.
    }
    onStarted(result);
    navigate("/pagamento/retorno-teste", {replace:true});
  };
  return <section className="space-y-3 rounded-2xl border border-turquoise/35 bg-night/80 p-4 sm:p-5">
    <h3 className="text-lg font-bold">{c[0]} · {review.method==="pix"?"Pix":"Mercado Pago"}</h3>
    <p className="text-sm text-amber-200">{c[17]}</p>
    {refused && <p role="alert" className="text-sm text-amber-100">{REVIEW_REQUIRED[lang]}</p>}
    {missing ? <p role="status">{c[3]}</p> : requiresReview ? null : <form className="space-y-3" onSubmit={e=>void start(e).catch(()=>{})}>
      {!!needed.length && <fieldset className="space-y-3"><legend className="text-sm">{c[2]}</legend>
        {needed.map(key=><label key={key} className="block text-sm"><span className="capitalize">{key.replace(/[_-]/g," ")}</span>
          <select required value={selected[key]??""} onChange={e=>setSelected(v=>({...v,[key]:e.target.value}))}
            className="mt-1 min-h-11 w-full rounded-lg border border-turquoise/40 bg-night p-2">
            <option value="">{c[16]}</option>
            {slots.filter(s=>s.tour_key===key).map(s=><option value={s.id} key={s.id}>
              {voucherDepartureTime(s.starts_at)}
            </option>)}
          </select></label>)}
      </fieldset>}
      <label className="block text-sm">{c[1]}<input required type="email" autoComplete="email" maxLength={200} value={email}
        onChange={e=>setEmail(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-turquoise/40 bg-night p-2"/></label>
      {error && <p role="alert" className="text-sm text-amber-100">{c[15]}</p>}
      <Button className="w-full bg-turquoise text-night" disabled={running} type="submit">{c[4]}</Button>
    </form>}
  </section>;
}

export function OnlineCheckoutReturn() {
  const lang = loadLang();
  const [session] = useState<Session|null>(()=>{
    try {
      const x=JSON.parse(sessionStorage.getItem(STORAGE)??"null");
      return x && typeof x.requestId==="string" && typeof x.proof==="string"
        ? {requestId:x.requestId,proof:x.proof,voucherPath:safeCheckoutVoucherPath(x.voucherPath??"")} : null;
    } catch {return null;}
  });
  return <main className="min-h-screen bg-night px-4 py-9">
    {session ? <CheckoutResult lang={lang} session={session}/> :
      <p role="status" className="mx-auto max-w-lg text-foreground">{COPY[lang][15]}</p>}
  </main>;
}
