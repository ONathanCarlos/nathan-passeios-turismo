import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { TOUR_CAPACITIES, isCountedTour, isTravelDate, saoPauloToday, availabilityText, availabilityCopy } from '@/lib/tourAvailability';
import { readBookingDraft, bookingDraftKey } from '@/lib/bookingDraft';
import type { Lang } from '@/lib/i18n';
export function useAvailabilityDate(tourKey?:string) {
 const [params,setParams]=useSearchParams();
 const draft=tourKey ? readBookingDraft(bookingDraftKey(tourKey))?.date : undefined;
 const selected=params.get('data');
 const date=isTravelDate(selected)?selected:isTravelDate(draft)?draft:saoPauloToday();
 const setDate=(value:string)=>{if(isTravelDate(value)) setParams(previous=>{previous.set('data',value);return previous;},{replace:true});};
 return {date,setDate};
}
export function useTourAvailability(date:string) {
 return useQuery({queryKey:['tour-availability',date],enabled:isTravelDate(date),queryFn:async()=>{
   const {data,error}=await supabase.functions.invoke('tour-availability',{body:{date}});
   if(error||data?.ok!==true||!Array.isArray(data.days)) throw new Error('availability_unconfirmed');
   return data.days as Array<{tour_key:string;date:string;remaining:number|null}>;
 },refetchInterval:()=>document.visibilityState==='visible'?20000:false,refetchIntervalInBackground:false,refetchOnWindowFocus:'always',staleTime:0,retry:false});
}
export function TourAvailability({tourKey,date,lang,today=false}:{tourKey:string;date:string;lang:Lang;today?:boolean}) {
 if(!isCountedTour(tourKey)||!isTravelDate(date)) return null;
 return <CountedAvailability tourKey={tourKey} date={date} lang={lang} today={today} />;
}
function CountedAvailability({tourKey,date,lang,today}:{tourKey:string;date:string;lang:Lang;today:boolean}) {
 const query=useTourAvailability(date);
 const remaining=query.isError?null:query.data?.find(d=>d.tour_key===tourKey&&d.date===date)?.remaining;
 return <p role="status" className="my-2 text-xs font-medium text-muted-foreground">{query.isPending?availabilityCopy[lang].loading:availabilityText(remaining,TOUR_CAPACITIES[tourKey],lang,today)}</p>;
}
