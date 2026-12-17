import { describe,it,expect,vi,beforeEach } from 'vitest';
import { render,screen,waitFor,cleanup,act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient,QueryClientProvider,focusManager } from '@tanstack/react-query';
import { TourAvailability } from '@/components/TourAvailability';
import { availabilityText,availabilityCopy,saoPauloToday,isTravelDate,TOUR_CAPACITIES } from '@/lib/tourAvailability';
const invoke=vi.hoisted(()=>vi.fn());
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke}}}));
beforeEach(()=>{cleanup();invoke.mockReset();});
describe('disponibilidade por data',()=>{
 it('seis ocupantes = 44; abaixo e igual metade',()=>{
  expect(availabilityText(44,50,'pt')).toBe('44 vagas para solicitar pela Ônix');
  expect(availabilityText(24,50,'pt')).toContain('Poucas vagas restantes');
  expect(availabilityText(25,50,'pt')).not.toContain('Poucas');
 });
 it('uma vaga usa singular em todos os idiomas, sem prometer disponibilidade',()=>{
  for(const lang of ['pt','es','en','fr','it'] as const) {
   expect(availabilityText(1,50,lang)).toBe(`1 ${availabilityCopy[lang].singular} · ${availabilityCopy[lang].few}`);
   expect(availabilityText(44,50,lang)).toBe(`44 ${availabilityCopy[lang].remaining}`);
   expect(availabilityText(0,50,lang)).toBe(availabilityCopy[lang].sold);
  }
  expect(availabilityText(1,50,'pt')).toBe('1 vaga para solicitar pela Ônix · Poucas vagas restantes');
 });
 it('zero esgotado; falha não inventa vagas',()=>{
  expect(availabilityText(0,50,'pt')).toBe('Sem vagas pela Ônix para esta data');
  expect(availabilityText(undefined,50,'pt')).toBe('Disponibilidade a confirmar');
  expect(availabilityText(51,50,'pt')).toBe('Disponibilidade a confirmar');
 });
 it('data em São Paulo e allowlist ISO',()=>{
  expect(saoPauloToday(new Date('2026-12-18T01:00:00Z'))).toBe('2026-12-17');
  expect(isTravelDate('2026-02-30')).toBe(false);
  expect(isTravelDate('17/12/2026')).toBe(false);
  expect(TOUR_CAPACITIES).toEqual({escuna:50,catamara:70,jardineira:20,arraial:30,cabofrio:30});
 });
 it('consulta com falha mostra a confirmar, não máximo',async()=>{
  invoke.mockResolvedValue({data:null,error:new Error('offline')});
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><TourAvailability tourKey="escuna" date="2026-12-17" lang="pt" /></QueryClientProvider></MemoryRouter>);
  await waitFor(()=>expect(invoke).toHaveBeenCalled());
  expect(screen.getByRole('status')).toHaveTextContent('Disponibilidade a confirmar');
  expect(screen.queryByText(/50 vagas/)).toBeNull();
  expect(screen.queryByText('Confirmação sujeita à disponibilidade do passeio')).toBeNull();
 });
 it('renderiza saldo agregado na data consultada',async()=>{
  invoke.mockResolvedValue({error:null,data:{ok:true,days:[{tour_key:'escuna',date:'2026-12-17',remaining:44}]}});
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><TourAvailability tourKey="escuna" date="2026-12-17" lang="pt" /></QueryClientProvider></MemoryRouter>);
  await screen.findByText(/44 vagas para solicitar pela Ônix/);
  expect(screen.getByRole('status')).toHaveTextContent('Confirmação sujeita à disponibilidade do passeio');
  expect(invoke).toHaveBeenCalledWith('tour-availability',{body:{date:'2026-12-17'}});
 });
 it('atualiza em 20s, pausa na aba oculta e consulta ao focar',async()=>{
  vi.useFakeTimers();
  let visibility = 'visible';
  const descriptor = Object.getOwnPropertyDescriptor(document,'visibilityState');
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>visibility});
  invoke.mockResolvedValue({error:null,data:{ok:true,days:[{tour_key:'escuna',date:'2026-12-17',remaining:44}]}});
  try {
   focusManager.setFocused(true);
   render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><TourAvailability tourKey="escuna" date="2026-12-17" lang="pt" /></QueryClientProvider></MemoryRouter>);
   await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
   expect(invoke).toHaveBeenCalledTimes(1);
   await act(async()=>{await vi.advanceTimersByTimeAsync(20000);});
   expect(invoke).toHaveBeenCalledTimes(2);
   visibility='hidden';focusManager.setFocused(false);
   await act(async()=>{await vi.advanceTimersByTimeAsync(40000);});
   expect(invoke).toHaveBeenCalledTimes(2);
   visibility='visible';
   await act(async()=>{focusManager.setFocused(true);await vi.advanceTimersByTimeAsync(0);});
   expect(invoke).toHaveBeenCalledTimes(3);
  } finally {
   cleanup();focusManager.setFocused(undefined);vi.useRealTimers();
   if(descriptor) Object.defineProperty(document,'visibilityState',descriptor);
   else delete (document as any).visibilityState;
  }
 });
});
