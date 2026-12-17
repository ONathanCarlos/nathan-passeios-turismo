import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { TOUR_CAPACITIES, isCountedTour, isTravelDate, saoPauloToday, availabilityText, availabilityCopy } from '@/lib/tourAvailability';
import { readBookingDraft, bookingDraftKey } from '@/lib/bookingDraft';
import type { Lang } from '@/lib/i18n';
import { useId } from 'react';
export function useAvailabilityDate(tourKey?:string) {
 const [params,setParams]=useSearchParams();
 const draft=tourKey ? readBookingDraft(bookingDraftKey(tourKey))?.date : undefined;
 const selected=params.get('data');
 const date=isTravelDate(selected)?selected:isTravelDate(draft)?draft:saoPauloToday();
 const setDate=(value:string)=>{if(isTravelDate(value)) setParams(previous=>{previous.set('data',value);return previous;},{replace:true});};
 return {date,setDate};
}
export function AvailabilityDateSelector({date,onChange,lang}:{date:string;onChange:(date:string)=>void;lang:Lang}) {
 const id=useId();
 return <div className="my-3 flex flex-wrap items-center gap-2 text-sm"><label htmlFor={id}>{availabilityCopy[lang].date} (Brasília)</label><input id={id} type="date" value={date} onChange={e=>onChange(e.target.value)} className="min-h-11 rounded-lg border border-border bg-background px-3 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-turquoise" /></div>;
}
export function TourAvailability({tourKey,date,lang}:{tourKey:string;date:string;lang:Lang}) {
 const counted=isCountedTour(tourKey);
 const query=useQuery({queryKey:['tour-availability',date],enabled:counted&&isTravelDate(date),queryFn:async()=>{
   const {data,error}=await supabase.functions.invoke('tour-availability',{body:{date}});
   if(error||data?.ok!==true||!Array.isArray(data.days)) throw new Error('availability_unconfirmed');
   return data.days as Array<{tour_key:string;date:string;remaining:number|null}>;
 },refetchInterval:()=>document.visibilityState==='visible'?20000:false,refetchIntervalInBackground:false,refetchOnWindowFocus:'always',staleTime:0,retry:false});
 if(tourKey==='lancha'||tourKey==='almoco') return null;
 const remaining=query.isError?null:query.data?.find(d=>d.tour_key===tourKey&&d.date===date)?.remaining;
 return <p role="status" className="my-3 text-sm text-muted-foreground"><span className="block text-xs">{date.split('-').reverse().join('/')} · Brasília</span>{counted?availabilityText(remaining,TOUR_CAPACITIES[tourKey],lang):availabilityCopy[lang].unknown}{counted&&typeof remaining==='number'&&Number.isInteger(remaining)&&remaining>0&&remaining<=TOUR_CAPACITIES[tourKey]&&<span className="block text-xs">{availabilityCopy[lang].confirmation}</span>}</p>;
}
