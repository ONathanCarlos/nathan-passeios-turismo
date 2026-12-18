import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateOccupancyAdmin } from "@/components/admin/DateOccupancyAdmin";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/lib/adminAuth", () => ({ getAdminToken: () => "test-admin" }));
afterEach(()=>{cleanup();vi.unstubAllEnvs();invoke.mockReset();});

describe("manual reservation uses a departure slot",()=>{
  it("requires an available configured departure and sends that exact option",async()=>{
    vi.stubEnv("VITE_ONIX_CHECKOUT_STAGING","1");
    invoke.mockImplementation(async(_:string,{body}:{body:{action:string}})=>{
      if(body.action==="availability_components") return {data:{ok:true,components:[{tour_key:"escuna",data_viagem:"2099-12-19"}],scheduled:[]}};
      if(body.action==="checkout_slots_for_day") return {data:{ok:true,slots:[{id:"specific-slot",time:"14:30",remaining:1}]}};
      return {data:{ok:true}};
    });
    render(<QueryClientProvider client={new QueryClient()}><DateOccupancyAdmin reservationId="fake-reservation"/></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button",{name:"Confirmar vagas",exact:true}));
    await screen.findByRole("option",{name:"escuna · 2099-12-19"});
    fireEvent.change(screen.getByRole("combobox",{name:/componente e data/i}),{target:{value:"escuna|2099-12-19"}});
    const schedule=await screen.findByRole("combobox",{name:"Horário do passeio"});
    const confirm=screen.getByRole("button",{name:"Confirmar vagas deste componente"});
    expect(confirm).toBeDisabled();
    fireEvent.change(schedule,{target:{value:"specific-slot"}});
    fireEvent.change(screen.getByRole("spinbutton",{name:"Adultos que embarcam"}),{target:{value:"1"}});
    fireEvent.click(confirm);
    await waitFor(()=>expect(invoke).toHaveBeenCalledWith("admin-data",{body:{
      action:"confirm_seats",token:"test-admin",id:"fake-reservation",tour_key:"escuna",date:"2099-12-19",
      adults:1,children:0,confirm:true,slot_id:"specific-slot",
    }}));
  });
});
