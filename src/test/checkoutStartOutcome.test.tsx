import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { OnlineCheckout } from "@/components/OnlineCheckout";
import { knownStartRefusal } from "../../supabase/functions/_shared/checkoutStartOutcome";

const {invoke} = vi.hoisted(()=>({invoke:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{functions:{invoke}}}));

const oldSlot={id:"old-slot",tour_key:"escuna",starts_at:"2099-12-01T12:00:00Z",remaining:3};
const newSlot={id:"new-slot",tour_key:"escuna",starts_at:"2099-12-01T15:00:00Z",remaining:3};
const review={requestId:"fake-request",proof:"fake-proof",voucherPath:"/v",method:"pix" as const,expectedCents:7000,ages:[]};
const data=(s:typeof oldSlot)=>({data:{ok:true,test:true,slots:[s],needed:["escuna"]},error:null});
const failure=(status:number,error:string,startOutcome?:string)=>({data:null,error:{context:new Response(JSON.stringify({ok:false,error,startOutcome}),{status})}});
const statusProbe=vi.fn();
function Probe(){return <output>{useLocation().pathname}</output>}
const mount=()=>render(<MemoryRouter initialEntries={["/reserva"]}><Probe/>
  <OnlineCheckout review={review} lang="pt" onStarted={statusProbe}/>
  <a href="https://wa.me/550000000000">Pré-reserva pelo WhatsApp</a>
</MemoryRouter>);
async function start(){
  fireEvent.change(await screen.findByRole("combobox"),{target:{value:oldSlot.id}});
  fireEvent.change(screen.getByRole("textbox",{name:"Seu e-mail"}),{target:{value:"teste@example.test"}});
  fireEvent.click(screen.getByRole("button",{name:"Gerar pagamento de teste"}));
}
describe("checkout start recovery",()=>{
  beforeEach(()=>{invoke.mockReset();statusProbe.mockClear();sessionStorage.clear();});
  afterEach(cleanup);
  it("keeps WhatsApp and refreshes slots for a definite pre-order refusal",async()=>{
    invoke.mockResolvedValueOnce(data(oldSlot)).mockResolvedValueOnce(failure(409,"insufficient_seats","not_started")).mockResolvedValueOnce(data(newSlot));
    mount();await start();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível iniciar");
    await screen.findByRole("option",{name:"12:00"});
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(screen.getByRole("link",{name:/WhatsApp/})).toBeVisible();
    expect(screen.getByText("/reserva")).toBeVisible();
    expect(statusProbe).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("onix.checkout.sandbox.v1")).toBeNull();
  });
  it("stays on review and disables repeat after stale amount",async()=>{
    invoke.mockResolvedValueOnce(data(oldSlot)).mockResolvedValueOnce(failure(409,"price_changed_review","not_started"));
    mount();await start();
    expect(await screen.findByRole("alert")).toHaveTextContent("Revise a reserva");
    expect(screen.queryByRole("button",{name:/Gerar pagamento/})).not.toBeInTheDocument();
    expect(screen.getByRole("link",{name:/WhatsApp/})).toBeVisible();
    expect(statusProbe).not.toHaveBeenCalled();
  });
  it.each([
    () => failure(503,"checkout_unavailable","not_started"),
    () => failure(409,"insufficient_seats"),
  ])("takes an ambiguous failure to status and does not issue again",async mockFailure=>{
    invoke.mockResolvedValueOnce(data(oldSlot)).mockResolvedValueOnce(mockFailure());
    mount();await start();
    await waitFor(()=>expect(statusProbe).toHaveBeenCalledExactlyOnceWith(null));
    expect(screen.getByText("/pagamento/retorno-teste")).toBeVisible();
    expect(sessionStorage.getItem("onix.checkout.sandbox.v1")).toContain("fake-request");
    expect(invoke.mock.calls.filter(([,arg])=>arg.body.action==="start")).toHaveLength(1);
  });
  it("does not accept unknown wire shapes as definitive",()=>{
    expect(knownStartRefusal({ok:false,error:"checkout_request_conflict",startOutcome:"not_started"},409)).toBeNull();
    expect(knownStartRefusal({ok:true,error:"insufficient_seats",startOutcome:"not_started"},409)).toBeNull();
  });
});
