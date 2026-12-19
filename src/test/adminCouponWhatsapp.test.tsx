import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StandardForm } from "@/components/StandardForm";
import { createReservaVoucherInDb, issueReservaVouchers } from "@/lib/db";

vi.mock("@/lib/db", () => ({createReservaInDb:vi.fn().mockResolvedValue("reservation-id"),createReservaVoucherInDb:vi.fn().mockResolvedValue("reservation-id"),issueReservaVouchers:vi.fn().mockResolvedValue({message:"Mensagem original com voucher"}),saveVoucherMessageInDb:vi.fn(),markCouponUsedInDb:vi.fn(),syncLead:vi.fn()}));
vi.mock("@/lib/cmsCache", () => ({ getCachedModal: () => undefined, isCmsModaisReady: () => true,getCmsTourPriceStatus:()=>"ready",getCachedTour:()=>({preco:100,ativo:true}),getCachedConfig:()=>undefined,isCmsConfigReady:()=>true,subscribeCmsCache:()=>()=>{},forceRefreshCms:{tours:vi.fn()}}));
vi.mock("@/lib/bookingDraft", () => ({bookingDraftKey:()=>"test",BOOKING_DRAFT_TTL_MS:600000,clearBookingDraft:vi.fn(),saveBookingDraft:()=>false,readBookingDraft:()=>({name:"Ana Costa",phone:{ddi:"+55",number:"22998001234"},pax:"4",adultDetails:[{name:"Ana Costa"},{name:"Bruno Teste"},{name:"Carla Teste"},{name:"Diego Teste"}],manualCode:"ADM10",date:"2026-12-20",hasKids:"no",payment:"pix"}),dateFromLocalKey:()=>new Date(2026,11,20)}));
vi.mock("@/components/PromoBanner",()=>({PromoBanner:()=>null}));
vi.mock("@/components/QrPromo",()=>({QrPromoBoot:()=>null}));
vi.mock("@/components/PageShell",()=>({PageShell:({children}:{children:React.ReactNode})=><div>{children}</div>}));
vi.mock("@/components/SummaryOutput",()=>({SummaryOutput:({text}:{text:string})=><div data-testid="summary">{text}</div>}));
vi.mock("@/components/TourAvailability",()=>({TourAvailability:()=>null}));
vi.mock("@/components/TourDatePicker",()=>({TourDatePicker:()=>null}));
vi.mock("@/components/PhoneInput",()=>({PhoneInput:()=>null,fullPhone:(p:{ddi:string;number:string})=>`${p.ddi}${p.number}`}));

const form = <StandardForm lang="pt" onLangChange={vi.fn()} onBack={vi.fn()} title="Escuna" titlePt="Passeio de Escuna" tourKey="escuna" backgroundImage="" />;
describe("desconto ADM na mensagem de WhatsApp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("informa R$40 de desconto com quatro adultos e ADM10, igual ao total calculado", async () => {
    render(form);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /gerar|reserva/i }));
    await waitFor(() => expect(issueReservaVouchers).toHaveBeenCalledTimes(1));
    const message = vi.mocked(issueReservaVouchers).mock.calls[0][0].messageBase;
    expect(message).toMatch(/Cupom aplicado: ADM10 \(−R\$\s*40(?:,00)?\)/);
    expect(message).toMatch(/TOTAL A PAGAR: R\$\s*380(?:,00)?/);
    expect(vi.mocked(createReservaVoucherInDb).mock.calls[0][0]).toMatchObject({
      valor_original: 400, valor_com_desconto: 380, cupom_aplicado: "ADM10",
    });
  });
});

describe("check-in na mensagem do WhatsApp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it.each(["cabofrio", "jardineira", "catamara", "arraial"] as const)(
    "não mostra ponto fixo nem 11h20 para %s",
    async (tourKey) => {
      render(<StandardForm lang="pt" onLangChange={vi.fn()} onBack={vi.fn()} title="Passeio teste" tourKey={tourKey} backgroundImage="" />);
      fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(screen.getByRole("button", { name: /gerar|reserva/i }));
      await waitFor(() => expect(issueReservaVouchers).toHaveBeenCalledTimes(1));
      const message = vi.mocked(issueReservaVouchers).mock.calls[0][0].messageBase;
      expect(message).not.toMatch(/Cabine 03|11h20|Local do Check-in/);
    },
  );
});
