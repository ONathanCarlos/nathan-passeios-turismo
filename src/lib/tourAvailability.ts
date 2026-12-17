import type { Lang } from './i18n';
export { TOUR_CAPACITIES, isTravelDate, isCountedTour } from '../../supabase/functions/_shared/tourAvailability';
export function saoPauloToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get=(type:string)=>parts.find(p=>p.type===type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export const availabilityCopy: Record<Lang, {date:string;remaining:string;singular:string;confirmation:string;few:string;sold:string;unknown:string}> = {
 pt:{date:'Data do passeio',remaining:'vagas para solicitar pela Ônix',singular:'vaga para solicitar pela Ônix',confirmation:'Confirmação sujeita à disponibilidade do passeio',few:'Poucas vagas restantes',sold:'Sem vagas pela Ônix para esta data',unknown:'Disponibilidade a confirmar'},
 es:{date:'Fecha del paseo',remaining:'plazas para solicitar a través de Ônix',singular:'plaza para solicitar a través de Ônix',confirmation:'Confirmación sujeta a la disponibilidad del paseo',few:'Pocas plazas restantes',sold:'Sin plazas a través de Ônix para esta fecha',unknown:'Disponibilidad por confirmar'},
 en:{date:'Tour date',remaining:'seats to request through Ônix',singular:'seat to request through Ônix',confirmation:'Confirmation subject to tour availability',few:'Few seats remaining',sold:'No seats through Ônix for this date',unknown:'Availability to be confirmed'},
 fr:{date:"Date de l’excursion",remaining:'places à demander auprès d’Ônix',singular:'place à demander auprès d’Ônix',confirmation:'Confirmation sous réserve de disponibilité de l’excursion',few:'Peu de places restantes',sold:'Aucune place auprès d’Ônix pour cette date',unknown:'Disponibilité à confirmer'},
 it:{date:'Data del tour',remaining:'posti da richiedere tramite Ônix',singular:'posto da richiedere tramite Ônix',confirmation:'Conferma soggetta alla disponibilità del tour',few:'Pochi posti rimasti',sold:'Nessun posto tramite Ônix per questa data',unknown:'Disponibilità da confermare'},
};
export function availabilityText(remaining:number|null|undefined,capacity:number,lang:Lang):string {
 const t=availabilityCopy[lang];
 if(typeof remaining !== "number" || !Number.isInteger(remaining) || remaining < 0 || remaining > capacity) return t.unknown;
 if(remaining===0) return t.sold;
 return `${remaining} ${remaining===1?t.singular:t.remaining}${remaining < capacity/2 ? ` · ${t.few}` : ''}`;
}
