import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { getAdminToken, useIsAdmin } from "@/lib/adminAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const testCheckoutEnabled = import.meta.env.DEV && import.meta.env.VITE_ONIX_TEST_CHECKOUT === "1";
const clientPath = "/passeios/escuna/pagamento-teste";
const officeWhatsApp = "5522998216796";
const status:Record<string,string>={review:"Dados antigos de teste",releasing:"Preparando o pagamento",pending:"Aguardando pagamento",paid:"Pagamento verificado",closed:"Pagamento encerrado",payment_review:"Pagamento em revisão manual"};
const failures:Record<string,string>={no_seats:"Não há vagas suficientes. Confira a disponibilidade atual.",quote_changed_rebook:"O valor mudou. É preciso fazer uma nova pré-reserva.",credit_sandbox_disabled:"Cartão suspenso neste sandbox até a conferência do checkout.",not_found:"Pré-reserva não encontrada.",storage_unavailable:"Banco de teste indisponível.",unauthorized:"Entre no ADM primeiro.",below_reserved_capacity:"Não foi possível alterar as vagas livres.",release_requires_review:"A ordem precisa de revisão manual.",day_not_open:"Data de teste indisponível.",invalid_day:"Escolha uma data de amanhã até 90 dias à frente, no horário de Búzios."};
const currency=(amount:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(amount/100);
const wa=(phone:string,message:string)=>"https://wa.me/"+phone+"?text="+encodeURIComponent(message);
type Key={id:string;proof:string};
type Voucher={code:string;name:string;day:string;seats:number;amount:number;message:string};
type Checkout={id:string;day:string;seats:number;method:string;state:string;amount:number;expires:string|null;
 payment:{pixCode?:string;pixImage?:string;cardUrl?:string}|null;voucher:Voucher|null};
type Day={available:number;open:boolean;base:number|null;central:boolean;mode:string};
type AdminRow={id:string;day:string;customer_name:string;email:string;phone:string;seats:number;method:string;amount_cents:number;state:string};
type AdminStock={available:number;held:number;confirmed:number;base:number;central:boolean};
type Job={checkout_id:string;channel:string;outcome:string};

async function call<T>(action:string,body:Record<string,unknown>={}):Promise<T>{
 const {data,error}=await supabase.functions.invoke("onix-test-checkout",{body:{...body,action}});
 if(error){
   const ctx=(error as Error & {context?:Response}).context;
   const result=await ctx?.json().catch(()=>null);
   throw Error(result?.error??"temporarily_unavailable");
 }
 if(data?.ok!==true) throw Error(data?.error??"temporarily_unavailable");
 return data as T;
}
const readKey=():Key|null=>{
 try {
   const fragment=new URLSearchParams(location.hash.slice(1));
   if(location.search || fragment.has("p")) history.replaceState(history.state,"",location.pathname);
   const candidate=fragment.get("p")?{id:fragment.get("id"),proof:fragment.get("p")}:JSON.parse(sessionStorage.getItem("onix_test_checkout")??"null");
   if(!candidate||!/^[a-f0-9-]{36}$/i.test(candidate.id)||!/^[a-f0-9]{64}$/.test(candidate.proof))return null;
   sessionStorage.setItem("onix_test_checkout",JSON.stringify(candidate));
   return candidate;
 }catch{return null;}
};
const attemptKey="onix_test_checkout_attempt";
const getAttempt=():Key|null=>{
 try {
   const item=JSON.parse(sessionStorage.getItem(attemptKey)??"null");
   return item&&/^[a-f0-9-]{36}$/i.test(item.id)&&/^[a-f0-9]{64}$/.test(item.proof)?item:null;
 }catch{return null;}
};
const alloc=():Key=>({id:crypto.randomUUID(),proof:Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("")});
const titleClass="text-2xl font-bold text-turquoise";
const sectionClass="space-y-3 rounded-xl border border-turquoise/30 p-4";
const errText=(e:unknown)=>failures[(e as Error)?.message]??"Não consegui concluir esta ação no ambiente de teste.";
const download=async(v:Voucher)=>{
 const {jsPDF}=await import("jspdf");
 const pdf=new jsPDF();
 pdf.setFontSize(18);pdf.text("Ônix Turismo Búzios | Voucher de teste",20,25);
 pdf.setFontSize(12);
 pdf.text(["NÃO É VÁLIDO PARA EMBARQUE","Pagamento verificado no ambiente de teste","Código: "+v.code,"Escuna: "+v.day,
   "Responsável: "+v.name,"Passageiros: "+v.seats,"Valor: "+currency(v.amount)],20,42);
 pdf.save(v.code+".pdf");
};
export function OnixTestCheckout(){
 const [key,setKey]=useState(readKey);
 const attempt=useRef<Key|null>(getAttempt());
 const checking=useRef(false);
 const [day,setDay]=useState("");
 const [stock,setStock]=useState<Day|null>(null);
 const [check,setCheck]=useState<Checkout|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [ages,setAges]=useState("");
 const [method,setMethod]=useState("pix");
 const [adults,setAdults]=useState(1);
 const refresh=useCallback(async(force=false)=>{
   if(!key||checking.current)return;
   checking.current=true;
   try{setCheck((await call<{checkout:Checkout}>(force?"refresh":"status",key)).checkout);}
   catch(e){if(force)setMessage(errText(e));}
   finally{checking.current=false;}
 },[key]);
 useEffect(()=>{
   const prior=attempt.current;
   if(key||!prior)return;
   let active=true;
   void call<{checkout:Checkout}>("status",prior).then(({checkout})=>{
     if(!active)return;
     sessionStorage.setItem("onix_test_checkout",JSON.stringify(prior));
     sessionStorage.removeItem(attemptKey);setCheck(checkout);setKey(prior);
   }).catch(()=>{/* The previous request may not have reached the server. Retry with its original proof. */});
   return ()=>{active=false;};
 },[key]);
 useEffect(()=>{
   if(!day||key)return;
   let valid=true;setStock(null);
   const load=()=>{void call<Day>("available",{day}).then(x=>{if(valid)setStock(x);}).catch(()=>{if(valid)setStock(null);});};
   load();const timer=window.setInterval(load,10000);
   return ()=>{valid=false;clearInterval(timer);};
 },[day,key]);
 useEffect(()=>{
   if(!key)return;
   void refresh(true);
   const timer=window.setInterval(()=>void refresh(false),5000);
   return ()=>clearInterval(timer);
 },[key,refresh]);
 useEffect(()=>{
   if(!key||!["pending","releasing"].includes(check?.state??""))return;
   const timer=window.setInterval(()=>void refresh(true),30_000);
   return ()=>clearInterval(timer);
 },[key,check?.state,refresh]);
 async function submit(e:FormEvent<HTMLFormElement>){
   e.preventDefault();if(busy||!stock?.open||!partyValid||party>stock.available||quote===null)return;
   const input=new FormData(e.currentTarget);
   const k=attempt.current??alloc();attempt.current=k;sessionStorage.setItem(attemptKey,JSON.stringify(k));setBusy(true);setMessage("");
   try {
     const agesInput=ages.trim()?ages.split(",").map(x=>x.trim()):[];
     if(agesInput.some(x=>!/^(?:[0-9]|10)$/.test(x)))throw Error("invalid_input");
     const {checkout}=await call<{checkout:Checkout}>("request",{...k,day,adults,ages:agesInput.map(Number),method,
       expected:quote,name:input.get("name"),email:input.get("email"),phone:input.get("phone"),accepted:input.get("approved")==="on"});
     sessionStorage.setItem("onix_test_checkout",JSON.stringify(k));sessionStorage.removeItem(attemptKey);setCheck(checkout);setKey(k);
   }catch(e){
     setMessage(errText(e));
     if(["no_seats","quote_changed_rebook","invalid_input","invalid_day","credit_sandbox_disabled"].includes((e as Error)?.message)){
       sessionStorage.removeItem(attemptKey);attempt.current=null;
       void call<Day>("available",{day}).then(setStock).catch(()=>setStock(null));
     }
   } finally{setBusy(false);}
 }
 const reset=()=>{sessionStorage.removeItem("onix_test_checkout");sessionStorage.removeItem(attemptKey);setKey(null);attempt.current=null;setCheck(null);setMessage("");};
 const priv=key?location.origin+clientPath+"#"+new URLSearchParams({id:key.id,p:key.proof}):"";
 const fields=ages.trim()?ages.split(",").map(x=>x.trim()):[];
 const kids=fields.map(Number);
 const party=adults+fields.length;
 const partyValid=Number.isInteger(adults)&&adults>=1&&party<=50&&fields.every(x=>/^(?:[0-9]|10)$/.test(x));
 const tour=stock?.base!=null?stock.base*adults+kids.filter(x=>x>=6).length*Math.round(stock.base/2):null;
 const quote=Number.isInteger(adults)&&tour!==null?(method==="credit"?Math.round(tour*110/100):tour)+(stock?.central?500*(adults+kids.filter(x=>x>=5).length):0):null;
 const copy=async(value:string)=>{try{await navigator.clipboard.writeText(value);setMessage("Copiado.");}catch{setMessage("Não consegui copiar. Você ainda pode selecionar o texto.");}};
 if(check?.state==="paid"&&check.voucher){
   const voucher=check.voucher;
   return <main className="mx-auto max-w-xl p-4 pb-24 space-y-4" aria-labelledby="onix-paid-heading">
     <h1 id="onix-paid-heading" className={titleClass}>Reserva concluída</h1>
     <p>Pagamento verificado no ambiente de teste. Este voucher não é válido para embarque.</p>
     <section className={sectionClass} aria-label="Confirmação de pagamento">
       <p>Escuna • {voucher.day} • {voucher.seats} passageiro(s)</p>
       <p>Voucher {voucher.code} • {currency(voucher.amount)}</p>
       <div className="flex flex-wrap items-center gap-3">
         <Button type="button" onClick={()=>void download(voucher).catch(e=>setMessage(errText(e)))}>Baixar voucher PDF</Button>
         <a href={wa(officeWhatsApp,voucher.message)} className="underline" target="_blank" rel="noopener noreferrer">Mandar reserva pelo WhatsApp</a>
       </div>
     </section>
     <Button type="button" variant="outline" onClick={reset}>Nova pré-reserva de teste</Button>
     {message&&<p role="status">{message}</p>}
   </main>;
 }
 return <main className="mx-auto max-w-xl p-4 pb-24 space-y-4">
   <Link to="/passeios/escuna" className="underline">Voltar à escuna</Link>
   <h1 className={titleClass}>Escuna • pagamento online de teste</h1>
   <p>Não use dinheiro, dados bancários ou contatos reais. Este fluxo não gera uma reserva válida.</p>
   {!key&&<form className={sectionClass} onSubmit={submit}>
     <label className="block">Data do passeio<Input type="date" required value={day} onChange={e=>setDay(e.target.value)}/></label>
     <p role="status">{day?(stock?stock.open?`${stock.available} vaga(s) no teste`:"Data de teste indisponível":"Consultando vagas de teste…"):"Escolha a data."}</p>
     <label className="block">Responsável<Input required name="name" maxLength={100} minLength={2} autoComplete="off"/></label>
     <label className="block">E-mail obrigatório<Input required name="email" type="email" maxLength={200} autoComplete="off"/></label>
     <label className="block">WhatsApp de teste com DDI<Input required name="phone" type="tel" maxLength={40} autoComplete="off"/></label>
     <label className="block">Adultos e pessoas a partir de 11 anos<Input type="number" min={1} max={50} required value={adults} onChange={e=>setAdults(Number(e.target.value))}/></label>
     <label className="block">Idades das crianças até 10 anos, separadas por vírgula<Input value={ages} maxLength={149} onChange={e=>setAges(e.target.value)}/></label>
     <label className="block">Pagamento <select className="block text-black rounded px-2" value={method} onChange={e=>setMethod(e.target.value)}>
       <option value="pix">Pix</option><option value="credit">Cartão de crédito</option></select></label>
     {quote!==null&&<p>Estimativa de teste: {currency(quote)}</p>}
     <label className="flex gap-2"><input type="checkbox" required name="approved"/>Entendo que este é um teste sem reserva real.</label>
     {stock&&partyValid&&party>stock.available&&<p role="alert">Seu grupo tem {party} pessoas, mas só há {stock.available} vagas.</p>}
     <Button disabled={busy||!stock?.open||!partyValid||party>stock.available||quote===null} type="submit">Ir para pagamento</Button>
   </form>}
   {key&&<section className={sectionClass}>
    <h2 className="text-lg font-semibold">{check?status[check.state]:"Consultando pré-reserva"}</h2>
    {check&&<p>{check.day} • {check.seats} passageiro(s) • {currency(check.amount)}</p>}
    <p>Guarde o seu link privado se quiser voltar ao pagamento depois.</p>
    <div className="flex gap-2 flex-wrap"><Button type="button" onClick={()=>void copy(priv)}>Copiar link privado</Button>
      <Button type="button" variant="outline" onClick={()=>void refresh(true)}>Consultar pagamento</Button>
      <Button type="button" variant="ghost" onClick={reset}>Nova pré-reserva</Button></div>
    {check?.state==="pending"&&<div className="space-y-2">
      {check.payment?.pixImage&&<img alt="QR Pix de sandbox" width="180" height="180" src={"data:image/png;base64,"+check.payment.pixImage}/>}
      {check.payment?.pixCode&&<><Input readOnly aria-label="Pix copia e cola de teste" value={check.payment.pixCode}/><Button onClick={()=>void copy(check.payment!.pixCode!)}>Copiar Pix de teste</Button></>}
      {check.payment?.cardUrl&&<a className="underline" href={check.payment.cardUrl} referrerPolicy="no-referrer">Abrir cartão no Mercado Pago de teste</a>}
      {!check.payment?.pixCode&&!check.payment?.cardUrl&&<p>Em modo simulado, o ADM pode apenas simular a resposta do provedor. Em sandbox, aguarde os dados de pagamento.</p>}
    </div>}

   </section>}
   {message&&<p role="status">{message}</p>}
 </main>;
}
export function OnixTestCheckoutAdmin(){
 const admin=useIsAdmin();
 const [rows,setRows]=useState<AdminRow[]>([]);
 const [stockDay,setStockDay]=useState("");
 const [adminStock,setAdminStock]=useState<AdminStock|null>(null);
 const [jobs,setJobs]=useState<Job[]>([]);
 const [mode,setMode]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const run=useCallback(<T,>(action:string,body:Record<string,unknown>={})=>call<T>(action,{...body,token:getAdminToken()}),[]);
 const list=useCallback(async()=>{try{
   const d=await run<{rows:AdminRow[];jobs:Job[];mode:string}>("admin_list");setRows(d.rows);setJobs(d.jobs);setMode(d.mode);
 }catch(e){setNotice(errText(e));}},[run]);
 useEffect(()=>{if(!admin)return;void list();const timer=window.setInterval(()=>void list(),6000);return()=>clearInterval(timer);},[admin,list]);
 const readAdminStock=useCallback(async()=>{
   if(!admin||!stockDay)return;
   try{setAdminStock(await run<AdminStock>("admin_stock",{day:stockDay}));}catch{setAdminStock(null);}
 },[admin,stockDay,run]);
 useEffect(()=>{setAdminStock(null);if(!admin||!stockDay)return;void readAdminStock();const timer=window.setInterval(()=>void readAdminStock(),10000);return()=>clearInterval(timer);},[admin,stockDay,readAdminStock]);
 if(!admin)return <main className="p-6"><Link to="/admin" className="underline">Entre no ADM</Link> e abra novamente o painel de teste.</main>;
 const act=async(action:string,body:Record<string,unknown>)=>{
   if(busy)return;setBusy(true);setNotice("");
   try{await run(action,body);await Promise.all([list(),readAdminStock()]);}catch(e){setNotice(errText(e));}finally{setBusy(false);}
 };
 return <main className="mx-auto max-w-3xl p-4 pb-24 space-y-4">
  <h1 className={titleClass}>ADM • Pagamentos de teste da escuna</h1>
  <Link to={clientPath} className="underline">Abrir tela do cliente</Link>
  <form className={sectionClass} onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    const base=f.get("base"),central=f.get("central");
    void act("admin_set_day",{day:f.get("day"),seats:Number(f.get("seats")),base:base?Math.round(Number(base)*100):null,central:central?central==="yes":null});
  }}>
    <h2 className="font-bold">Atualizar vagas livres para venda</h2>
    <label className="block">Data<Input required type="date" name="day" value={stockDay} onChange={e=>setStockDay(e.target.value)}/></label>
    {adminStock&&<p role="status">{adminStock.available} livres • {adminStock.held} retidas/em revisão • {adminStock.confirmed} confirmadas.</p>}
    <label className="block">Vagas livres para venda<Input required type="number" min={0} max={50} name="seats"/></label>
    <p>Informe o saldo que pode vender agora. Não descontamos reservas já contabilizadas no saldo informado.</p>
    <label className="block">Tarifa Pix de teste (opcional)<Input type="number" step="0.01" min={1} max={1000} name="base" placeholder="Manter tarifa atual"/></label>
    <label className="block">Cruzeiro no Píer Central <select className="block text-black rounded px-2" name="central">
      <option value="">Manter regra de teste</option><option value="yes">Sim</option><option value="no">Não</option>
    </select></label>
    <Button type="submit" disabled={busy}>Salvar dia</Button>
  </form>
  {notice&&<p role="status">{notice}</p>}
  <h2 className="font-semibold">Reservas e pagamentos de teste</h2>
  <p>Estornos são manuais no Mercado Pago; este painel não inicia estornos.</p>
  {rows.length===0&&<p>Nenhuma pré-reserva de teste.</p>}
  {rows.map(r=><article className={sectionClass} key={r.id}>
    <h3 className="font-semibold">{r.customer_name} • {status[r.state]}</h3>
    <p>{r.day} • {r.seats} vaga(s) • {currency(r.amount_cents)} • {r.method==="pix"?"Pix":"Cartão"}</p>
    <p>{r.email}</p>
    {r.state==="releasing"&&<Button disabled={busy} onClick={()=>void act("admin_release",{id:r.id})}>Retentar emissão já iniciada</Button>}
    {mode==="mock"&&r.state==="pending"&&<Button variant="outline" disabled={busy} onClick={()=>void act("admin_mock_paid",{id:r.id})}>Simular aprovação</Button>}
    {r.state==="paid"&&<a className="underline" href={wa(r.phone,"Olá, "+r.customer_name+". Sua reserva de teste de escuna para "+r.day+" foi confirmada. Código TESTE-"+r.id.slice(0,8).toUpperCase()+".")} target="_blank" rel="noopener noreferrer">Mandar reserva ao cliente pelo WhatsApp</a>}
    {jobs.filter(j=>j.checkout_id===r.id).map(j=><p key={j.channel}>{j.channel==="admin_push"?"Notificação do ADM":"E-mail do cliente"}: {j.outcome==="queued"?"na fila de teste, não enviado":j.outcome}</p>)}
  </article>)}
 </main>;
}
