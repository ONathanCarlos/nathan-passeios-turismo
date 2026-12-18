import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { OnixTestCheckout } from "@/pages/OnixTestCheckout";

const invoke=vi.hoisted(()=>vi.fn());
vi.mock("@/integrations/supabase/client",()=>({supabase:{functions:{invoke}}}));
vi.mock("@/lib/adminAuth",()=>({getAdminToken:()=>null,useIsAdmin:()=>false}));

const id="ac5b3b8a-7d1e-4f25-8a58-7f41cb808c4b";
const proof="a".repeat(64);
const gateway="https://www.mercadopago.com.br/checkout/v1/redirect";
const date="2030-01-03";
const base={id, day:date, seats:2, method:"credit", amount:7700, expires:null};
afterEach(()=>{
  cleanup();
  sessionStorage.clear();
  history.replaceState(null,"","/");
  vi.useRealTimers();
  invoke.mockReset();
});

it("ignora sucesso na URL, retorna no mesmo navegador e libera voucher só depois do servidor",async()=>{
  vi.useFakeTimers();
  sessionStorage.setItem("onix_test_checkout",JSON.stringify({id,proof}));
  history.replaceState(null,"","/passeios/escuna/pagamento-teste?status=approved");
  invoke.mockResolvedValue({data:{ok:true,checkout:{...base,state:"pending",payment:{cardUrl:gateway},voucher:null}},error:null});
  render(<MemoryRouter><OnixTestCheckout/></MemoryRouter>);
  await act(async()=>{});
  expect(screen.queryByRole("button",{name:/baixar voucher/i})).toBeNull();
  const link=screen.getByRole("link",{name:/abrir cartão/i});
  expect(link).toHaveAttribute("href",gateway);
  expect(link).not.toHaveAttribute("target","_blank");
  expect(link).toHaveAttribute("referrerpolicy","no-referrer");
  expect(location.search).toBe("");
  invoke.mockResolvedValue({data:{ok:true,checkout:{...base,state:"paid",payment:null,voucher:{code:"TESTE-AC5B3B8A",name:"Pessoa Teste",day:date,seats:2,amount:7700,message:"Reserva de teste"} }},error:null});
  await act(async()=>{await vi.advanceTimersByTimeAsync(5500);});
  expect(screen.getByRole("heading",{name:/reserva concluída/i})).toBeVisible();
  expect(screen.getByRole("button",{name:/baixar voucher/i})).toBeVisible();
  expect(screen.getByRole("link",{name:/mandar reserva pelo whatsapp/i})).toBeVisible();
  expect(screen.queryByRole("link",{name:/abrir cartão/i})).toBeNull();
});

it("consulta novamente o provedor sem clique se o aviso de pagamento atrasar",async()=>{
  vi.useFakeTimers();
  sessionStorage.setItem("onix_test_checkout",JSON.stringify({id,proof}));
  invoke.mockResolvedValue({data:{ok:true,checkout:{...base,state:"pending",payment:{cardUrl:gateway},voucher:null}},error:null});
  render(<MemoryRouter><OnixTestCheckout/></MemoryRouter>);
  await act(async()=>{});
  const refreshes=()=>invoke.mock.calls.filter(([,arg])=>arg.body.action==="refresh").length;
  expect(refreshes()).toBe(1);
  await act(async()=>{await vi.advanceTimersByTimeAsync(29_000);});
  expect(refreshes()).toBe(1);
  await act(async()=>{await vi.advanceTimersByTimeAsync(1_500);});
  expect(refreshes()).toBe(2);
  expect(invoke.mock.calls.filter(([,arg])=>arg.body.action==="status")).toHaveLength(5);
  expect(screen.queryByRole("button",{name:/baixar voucher/i})).toBeNull();
});
