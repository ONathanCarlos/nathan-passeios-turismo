import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SummaryOutput } from "@/components/SummaryOutput";
import { buildLunchBookingMessage, calculateLunchBookingAmounts } from "@/lib/cmsLunchBooking";
import { buildCompactVoucherMessage } from "../../supabase/functions/_shared/voucherMessage";

describe("pre-reservation WhatsApp handoff", () => {
  it.each([
    ["pt", "a vaga ainda não está garantida"],
    ["es", "tu plaza aún no está garantizada"],
    ["en", "your place isn’t guaranteed yet"],
    ["fr", "votre place n’est pas encore garantie"],
    ["it", "il posto non è ancora garantito"],
  ] as const)("shows the pre-reservation state and preserves the message for %s", (lang, notice) => {
    const body = buildLunchBookingMessage({
      tourTitle: "Almoço Buffet",
      responsibleName: "Ana Lima",
      phone: "+55 22 99999 1111",
      date: "27/12/2026",
      guests: [{ name: "Ana Lima", age: "35" }, { name: "João Lima", age: "12" }],
      paymentLabel: "Cartão de crédito",
      amounts: calculateLunchBookingAmounts(65, 2, true),
    });
    const voucher = "https://example.test/v?token=ficticio";
    const text = buildCompactVoucherMessage(lang, "ONX-TESTE", body, voucher);
    render(<SummaryOutput text={text} lang={lang} rows={[]} onReset={() => undefined} tourTitle="Almoço Buffet" />);
    expect(screen.getByText((content) => content.includes(notice))).toBeInTheDocument();
    const anchor = screen.getByRole("link", { name: /whatsapp/i });
    const href = new URL(anchor.getAttribute("href")!);
    expect(href.origin + href.pathname).toBe("https://wa.me/5522998216796");
    expect(href.searchParams.get("text")).toBe(text);
    expect(text).toContain("NOVA PRÉ-RESERVA");
    expect(text).toContain("aguardando pagamento e confirmação");
    expect(text).toContain("João Lima");
    expect(text).toContain("143,00");
    expect(text).toContain("preferência informada");
    expect(text).toContain(voucher);
  });
});
