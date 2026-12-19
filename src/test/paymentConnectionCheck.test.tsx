// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://onixturismobuzios.com.br/"}
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentConnectionCheck } from "@/components/admin/PaymentConnectionCheck";

const fixture=vi.hoisted(()=>({auth:true,session:"fixture-adm-only",invoke:vi.fn()}));
vi.mock("@/lib/adminAuth",()=>({useIsAdmin:()=>fixture.auth,getAdminToken:()=>fixture.session}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{functions:{invoke:fixture.invoke}}}));
afterEach(()=>{cleanup();fixture.auth=true;fixture.session="fixture-adm-only";fixture.invoke.mockReset();});

describe("private Mercado Pago connection check",()=>{
  it("does not render when the visitor is not signed in as ADM",()=>{
    fixture.auth=false;
    render(<PaymentConnectionCheck />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(fixture.invoke).not.toHaveBeenCalled();
  });
  it("uses the existing session and only reports verified read-only success",async()=>{
    fixture.invoke.mockResolvedValue({data:{ok:true,connected:true,chargingEnabled:false},error:null});
    render(<PaymentConnectionCheck />);
    expect(fixture.invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Verificar conexão com Mercado Pago"}));
    expect(await screen.findByRole("status")).toHaveTextContent("Cobranças continuam desativadas.");
    expect(fixture.invoke).toHaveBeenCalledWith("onix-payment-readiness",{body:{token:"fixture-adm-only"}});
  });
  it("does not print a raw provider error",async()=>{
    fixture.invoke.mockRejectedValue(new Error("private provider response"));
    render(<PaymentConnectionCheck />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível confirmar");
    expect(screen.queryByText("private provider response")).not.toBeInTheDocument();
  });
});
