import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StandardForm } from "@/components/StandardForm";
import { saveQrPromo } from "@/lib/qrPromo";
import { createReservaVoucherInDb, issueReservaVouchers } from "@/lib/db";

const config = vi.hoisted(() => ({ email: false }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: { ok: true, email: config.email }, error: null })) } },
}));
vi.mock("@/lib/db", () => ({createReservaInDb:vi.fn().mockResolvedValue("reservation-id"),createReservaVoucherInDb:vi.fn().mockResolvedValue("reservation-id"),issueReservaVouchers:vi.fn().mockResolvedValue({message:"Mensagem original com voucher"}),saveVoucherMessageInDb:vi.fn(),markCouponUsedInDb:vi.fn(),syncLead:vi.fn()}));
vi.mock("@/lib/cmsCache", () => ({ getCachedModal: () => ({ ativo: true, percentual: 20, regra: { tourKeys: ["escuna"], tablePrices: { escuna: 100 } } }), isCmsModaisReady: () => true,getCmsTourPriceStatus:()=>"ready",getCachedTour:()=>({preco:90,ativo:true}),getCachedConfig:()=>undefined,isCmsConfigReady:()=>true,subscribeCmsCache:()=>()=>{},forceRefreshCms:{tours:vi.fn()}}));
vi.mock("@/lib/bookingDraft", () => ({bookingDraftKey:()=>"test",BOOKING_DRAFT_TTL_MS:600000,clearBookingDraft:vi.fn(),saveBookingDraft:()=>false,readBookingDraft:()=>({name:"Ana Costa",phone:{ddi:"+55",number:"22998001234"},pax:"1",date:"2026-12-20",hasKids:"no",payment:"pix"}),dateFromLocalKey:()=>new Date(2026,11,20)}));
vi.mock("@/components/PromoBanner",()=>({PromoBanner:()=>null}));
vi.mock("@/components/QrPromo",()=>({QrPromoBoot:()=>null}));
vi.mock("@/components/PageShell",()=>({PageShell:({children}:{children:React.ReactNode})=><div>{children}</div>}));
vi.mock("@/components/SummaryOutput",()=>({SummaryOutput:({text}:{text:string})=><div data-testid="summary">{text}</div>}));
vi.mock("@/components/TourDatePicker",()=>({TourDatePicker:()=>null}));
vi.mock("@/components/PhoneInput",()=>({PhoneInput:()=>null,fullPhone:(p:{ddi:string;number:string})=>`${p.ddi}${p.number}`}));

const form = <StandardForm lang="pt" onLangChange={vi.fn()} onBack={vi.fn()} title="Escuna" titlePt="Passeio de Escuna" tourKey="escuna" backgroundImage="" />;
describe("QR20 booking from a campaign visit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.email = false;
    localStorage.clear();
    window.history.replaceState({}, "", "/passeios/escuna");
    saveQrPromo({ campaign: "qr20", percent: 20, activatedAt: "now" });
  });

  it("sends the table-price discount and undiscounted pier fee to the voucher/WhatsApp flow", async () => {
    render(form);
    expect(screen.getByText(/20% sobre o preço cheio de tabela/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /gerar|reserva/i }));
    await waitFor(() => expect(createReservaVoucherInDb).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createReservaVoucherInDb).mock.calls[0][0]).not.toHaveProperty("email");
    expect(vi.mocked(createReservaVoucherInDb).mock.calls[0][0]).toMatchObject({
      valor_original: 100,
      valor_com_desconto: 85,
      cupom_aplicado: null,
    });
    await waitFor(() => expect(issueReservaVouchers).toHaveBeenCalledTimes(1));
    const message = vi.mocked(issueReservaVouchers).mock.calls[0][0].messageBase;
    expect(message).toContain("Desconto QR20: 20% sobre a tarifa cheia");
    expect(message).toContain("Taxa de embarque");
    expect(message).toMatch(/TOTAL A PAGAR: R\$\s*85(?:,00)?/);
  });

  it("passes the optional email to the existing booking and never adds it to WhatsApp", async () => {
    config.email = true;
    render(form);
    const email = await screen.findByLabelText("E-mail (opcional)");
    fireEvent.change(email, { target: { value: "cliente@example.test" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /gerar|reserva/i }));
    await waitFor(() => expect(createReservaVoucherInDb).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createReservaVoucherInDb).mock.calls[0][0]).toMatchObject({
      email: "cliente@example.test", valor_com_desconto: 85,
    });
    await waitFor(() => expect(issueReservaVouchers).toHaveBeenCalledTimes(1));
    expect(vi.mocked(issueReservaVouchers).mock.calls[0][0].messageBase).not.toContain("cliente@example.test");
  });
});
