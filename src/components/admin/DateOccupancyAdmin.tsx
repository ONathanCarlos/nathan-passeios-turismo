import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminToken } from '@/lib/adminAuth';
import { supabase } from '@/integrations/supabase/client';
import { TOUR_CAPACITIES, isCountedTour, saoPauloToday } from '@/lib/tourAvailability';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
async function admin(action:string,payload:Record<string,unknown>) {
 const {data,error}=await supabase.functions.invoke('admin-data',{body:{action,token:getAdminToken(),...payload}});
 if(error||data?.ok!==true) throw new Error('Não foi possível salvar. Confira a ocupação externa, os componentes datados e o limite de vagas.');
 return data;
}
function CountInput({label,value,set}:{label:string;value:number;set:(n:number)=>void}) {
 return <label className="block text-sm">{label}<input type="number" min="0" max="500" step="1" required value={value} onChange={e=>set(e.target.valueAsNumber)} className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3" /></label>;
}
export function DateOccupancyAdmin({reservationId,onSaved}:{reservationId?:string;onSaved?:()=>void}) {
 const [open,setOpen]=useState(false);
 const [key,setKey]=useState('escuna'); const [date,setDate]=useState(saoPauloToday);
 const [adults,setAdults]=useState(0);const [children,setChildren]=useState(0);const [external,setExternal]=useState(0);
 const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 const cache=useQueryClient();
 const components=useQuery({queryKey:['availability-components',reservationId],enabled:open&&!!reservationId,queryFn:()=>admin('availability_components',{id:reservationId}),retry:false});
 const stage = import.meta.env.VITE_ONIX_CHECKOUT_STAGING === '1';
 const items=Array.from(new Map((components.data?.components||[]).filter((i:{tour_key:string})=>stage ? !/(^|[_-])(?:lancha|almoco)($|[_-])/i.test(i.tour_key) : isCountedTour(i.tour_key)).map((i:{tour_key:string;data_viagem:string})=>[`${i.tour_key}|${i.data_viagem}`,i])).values()) as Array<{tour_key:string;data_viagem:string}>;
 const [component,setComponent]=useState('');
 const chosen=items.find(i=>`${i.tour_key}|${i.data_viagem}`===component);
 const [selectedDeparture,setSelectedDeparture]=useState('');
 const departureOptions=useQuery({queryKey:['checkout-slots-choice',chosen?.tour_key,chosen?.data_viagem],
  enabled:stage&&open&&!!chosen,queryFn:()=>admin('checkout_slots_for_day',{tour_key:chosen!.tour_key,date:chosen!.data_viagem}),retry:false});
 const scheduled = components.data?.scheduled?.find((row:{tour_key:string;travel_date:string})=>chosen?.tour_key===row.tour_key&&chosen?.data_viagem===row.travel_date);
 const departures=(departureOptions.data?.slots??[]) as {id:string;time:string;remaining:number}[];
 const slotRequired=stage&&!!chosen;
 const stageLoading=stage&&!!chosen&&(departureOptions.isPending||departureOptions.isError);
 const save=async(confirm=true)=>{
  setBusy(true);setMessage('');
  try {
   if(reservationId) {
    if(!chosen) throw new Error('Selecione um componente estruturado do voucher. Sem ele, não é seguro contabilizar esta reserva.');
    const slot = stage ? (confirm ? selectedDeparture || scheduled?.slot_id : scheduled?.slot_id) : undefined;
    if(stageLoading || (slotRequired && !slot)) throw new Error("Selecione o horário cadastrado antes de registrar as vagas.");
    await admin('confirm_seats',{id:reservationId,tour_key:chosen.tour_key,date:chosen.data_viagem,adults,children,confirm,slot_id:slot});
   } else await admin('review_day_occupancy',{tour_key:key,date,seats:external});
   setMessage(confirm?'Ocupação registrada.':'Confirmação de vagas removida.');
   await cache.invalidateQueries({queryKey:['tour-availability']});
   await cache.invalidateQueries({queryKey:['availability-components',reservationId]});
   if(stage) await cache.invalidateQueries({queryKey:['checkout-slots-choice']});
   onSaved?.();
  } catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
 };
 return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="outline" className="min-h-11">{reservationId?'Confirmar vagas':'Revisar ocupação externa'}</Button></DialogTrigger><DialogContent><DialogTitle>{reservationId?'Confirmar vagas por componente':'Ocupação fora do site'}</DialogTitle><DialogDescription>{reservationId?'Marcar o status geral como Concluída sem confirmação estruturada não abate vagas. Informe todos que embarcam, inclusive crianças gratuitas, por componente e data.':'Registre a quantidade de lugares comprometidos fora do site para este passeio/data. Zero também exige conferência. Inclua reservas antigas ou sem componente que ocupam lugares e não têm confirmação explícita, sem duplicar as confirmadas. A cota é o limite operacional da Ônix, não a lotação física nem uma garantia de vagas. Operadores vendem independentemente e podem oferecer outro horário ou barco.'}</DialogDescription>
 {reservationId ? <>
 {components.isPending&&<p role="status">Consultando componentes…</p>}
 {components.isError&&<p role="alert">Não foi possível consultar os componentes.</p>}
 {!components.isPending&&!components.isError&&!items.length&&<p>Sem componentes datados inequívocos: disponibilidade a confirmar. Não inferimos o passeio pelo nome da reserva.</p>}
 {!!items.length&&<label>Componente e data<select className="block min-h-11 w-full bg-background border border-border rounded-lg" value={component} onChange={e=>{setComponent(e.target.value);setSelectedDeparture('');}}><option value="">Selecione</option>{items.map(i=><option key={`${i.tour_key}|${i.data_viagem}`} value={`${i.tour_key}|${i.data_viagem}`}>{i.tour_key} · {i.data_viagem}</option>)}</select></label>}
 {chosen&&<p>{components.data?.confirmations?.some((c:{tour_key:string;travel_date:string})=>c.tour_key===chosen.tour_key&&c.travel_date===chosen.data_viagem)?'Confirmação explícita existente.':'Sem confirmação explícita.'}</p>}
 {stage && departureOptions.isError && chosen && <p role="alert">Não foi possível conferir os horários. Não confirme vagas até recarregar.</p>}
 {stage && chosen && departureOptions.isSuccess && departures.length===0 && <p role="status">Cadastre o horário e as vagas deste passeio antes de confirmar.</p>}
 {stage && !!departures.length && <label className="block">Horário do passeio<select aria-label="Horário do passeio" className="block min-h-11 w-full bg-background border border-border rounded-lg" value={scheduled?.slot_id || selectedDeparture} onChange={e=>setSelectedDeparture(e.target.value)} disabled={!!scheduled}><option value="">Selecione o horário</option>{departures.map(slot=><option key={slot.id} value={slot.id}>{slot.time} · {slot.remaining} vagas</option>)}</select></label>}
 <CountInput label="Adultos que embarcam" value={adults} set={setAdults}/><CountInput label="Crianças que embarcam (incluindo gratuitas)" value={children} set={setChildren}/>
 </>:<><label>Passeio<select value={key} onChange={e=>setKey(e.target.value)} className="block min-h-11 w-full bg-background border border-border rounded-lg">{Object.keys(TOUR_CAPACITIES).map(k=><option key={k}>{k}</option>)}</select></label><label>Data do passeio (Brasília)<input type="date" required value={date} onChange={e=>setDate(e.target.value)} className="block min-h-11 w-full bg-background border border-border rounded-lg" /></label><CountInput label="Lugares comprometidos fora do site" value={external} set={setExternal}/></>}
 <p role="status">{message}</p><Button disabled={busy||stageLoading||(!!reservationId&&!chosen)||(slotRequired&&!selectedDeparture&&!scheduled)} onClick={()=>void save()}>{reservationId?'Confirmar vagas deste componente':'Salvar ocupação'}</Button>{reservationId&&<Button variant="outline" disabled={busy||stageLoading||!chosen||(slotRequired&&!scheduled)} onClick={()=>void save(false)}>Reverter vagas deste componente</Button>}
 </DialogContent></Dialog>;
}
