import type { Lang } from './i18n';
export { TOUR_CAPACITIES, isTravelDate, isCountedTour } from '../../supabase/functions/_shared/tourAvailability';
export function saoPauloToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get=(type:string)=>parts.find(p=>p.type===type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export const availabilityCopy: Record<Lang, {date:string;remaining:string;few:string;sold:string;unknown:string}> = {
 pt:{date:'Data do passeio',remaining:'vagas disponíveis',few:'Poucas vagas restantes',sold:'Esgotado para esta data',unknown:'Disponibilidade a confirmar'},
 es:{date:'Fecha del paseo',remaining:'plazas disponibles',few:'Pocas plazas restantes',sold:'Agotado para esta fecha',unknown:'Disponibilidad por confirmar'},
 en:{date:'Tour date',remaining:'seats available',few:'Few seats remaining',sold:'Sold out for this date',unknown:'Availability to be confirmed'},
 fr:{date:"Date de l’excursion",remaining:'places disponibles',few:'Peu de places restantes',sold:'Complet pour cette date',unknown:'Disponibilité à confirmer'},
 it:{date:'Data del tour',remaining:'posti disponibili',few:'Pochi posti rimasti',sold:'Esaurito per questa data',unknown:'Disponibilità da confermare'},
};
export function availabilityText(remaining:number|null|undefined,capacity:number,lang:Lang):string {
 const t=availabilityCopy[lang];
 if(typeof remaining !== "number" || !Number.isInteger(remaining) || remaining < 0 || remaining > capacity) return t.unknown;
 if(remaining===0) return t.sold;
 return `${remaining} ${t.remaining}${remaining < capacity/2 ? ` · ${t.few}` : ''}`;
}
