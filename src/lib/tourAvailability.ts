import type { Lang } from './i18n';
export { TOUR_CAPACITIES, isTravelDate, isCountedTour } from '../../supabase/functions/_shared/tourAvailability';
export function saoPauloToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get=(type:string)=>parts.find(p=>p.type===type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export const availabilityCopy: Record<Lang, {remaining:string;singular:string;today:string;confirmation:string;loading:string;few:string;sold:string;soldToday:string;unknown:string}> = {
 pt:{remaining:'vagas disponíveis',singular:'vaga disponível',today:'hoje',confirmation:'A vaga só é garantida após a confirmação da Ônix.',loading:'Consultando vagas…',few:'Poucas vagas restantes',sold:'Sem vagas para esta data',soldToday:'Sem vagas disponíveis hoje',unknown:'Disponibilidade a confirmar'},
 es:{remaining:'plazas disponibles',singular:'plaza disponible',today:'hoy',confirmation:'La plaza solo está garantizada tras la confirmación de Ônix.',loading:'Consultando plazas…',few:'Pocas plazas restantes',sold:'Sin plazas para esta fecha',soldToday:'Sin plazas disponibles hoy',unknown:'Disponibilidad por confirmar'},
 en:{remaining:'seats available',singular:'seat available',today:'today',confirmation:'Your seat is only guaranteed after confirmation by Ônix.',loading:'Checking seats…',few:'Few seats remaining',sold:'No seats for this date',soldToday:'No seats available today',unknown:'Availability to be confirmed'},
 fr:{remaining:'places disponibles',singular:'place disponible',today:"aujourd’hui",confirmation:'La place est garantie uniquement après confirmation par Ônix.',loading:'Vérification des places…',few:'Peu de places restantes',sold:'Aucune place pour cette date',soldToday:"Aucune place disponible aujourd’hui",unknown:'Disponibilité à confirmer'},
 it:{remaining:'posti disponibili',singular:'posto disponibile',today:'oggi',confirmation:'Il posto è garantito solo dopo la conferma di Ônix.',loading:'Verifica dei posti…',few:'Pochi posti rimasti',sold:'Nessun posto per questa data',soldToday:'Nessun posto disponibile oggi',unknown:'Disponibilità da confermare'},
};
export function availabilityText(remaining:number|null|undefined,capacity:number,lang:Lang,today=false):string {
 const t=availabilityCopy[lang];
 if(typeof remaining !== "number" || !Number.isInteger(remaining) || remaining < 0 || remaining > capacity) return t.unknown;
 if(remaining===0) return today?t.soldToday:t.sold;
 return `${remaining} ${remaining===1?t.singular:t.remaining}${today?` ${t.today}`:''}${remaining < capacity/2 ? ` · ${t.few}` : ''}`;
}
