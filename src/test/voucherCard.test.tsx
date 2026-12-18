import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoucherCard } from "@/components/vouchers/VoucherCard";
import { VOUCHER_COPY } from "@/lib/vouchers";
import type { IssuedVoucherItem, PublicVoucher } from "@/lib/db";

const cms = vi.hoisted(() => ({
  tours: {} as Record<string, { imagem_url: string | null; gallery_imagens: string[]; ativo?: boolean }>,
  listeners: new Set<() => void>(),
}));
vi.mock("@/lib/cmsCache", () => ({
  getCachedConfig: () => undefined,
  getCachedTour: (key: string) => cms.tours[key],
  subscribeCmsCache: (fn: () => void) => { cms.listeners.add(fn); return () => cms.listeners.delete(fn); },
}));
vi.mock("../lib/cmsCache", async () => {
  return {
    getCachedConfig: () => undefined,
    getCachedTour: (key: string) => cms.tours[key],
    subscribeCmsCache: (fn: () => void) => { cms.listeners.add(fn); return () => cms.listeners.delete(fn); },
  };
});

const voucher: PublicVoucher = {
  reservation_code: "ONX-DEMO-001",
  language: "pt",
  passenger_name: "Júlia Almeida",
  travel_date: "2026-12-22",
  total_people: 4,
  items: [],
};
const item = (key: string, template: string | null = key): IssuedVoucherItem => ({
  order: 1, tour_key: key, code: key + "-01", name: "Passeio de teste", date: "2026-12-22",
  schedule: key === "escuna" ? "11:00h" : "A confirmar", template_key: template,
});
const cover = (container: HTMLElement) => container.querySelector("[data-voucher-cover]");
afterEach(() => { cleanup(); cms.tours = {}; });

describe("shared dynamic voucher", () => {
  it("picks the first CMS photo for an existing Escuna voucher and refreshes it without reissuing", () => {
    cms.tours.escuna = { imagem_url: "/first.png", gallery_imagens: ["/second.png"] };
    const screen = render(<VoucherCard voucher={voucher} item={item("escuna")} lang="pt" />);
    expect(cover(screen.container)).toHaveAttribute("src", "/first.png");
    expect(screen.getByText("ONX-DEMO-001")).toBeInTheDocument();
    expect(screen.getByText("Júlia Almeida")).toBeInTheDocument();
    expect(screen.getByText("22 de dezembro de 2026")).toBeInTheDocument();
    expect(screen.getByText(/até 11h20/i)).toBeInTheDocument();
    expect(screen.queryByText("11:00h")).not.toBeInTheDocument();
    expect(screen.queryByText(/pagamento aprovado/i)).not.toBeInTheDocument();

    act(() => {
      cms.tours.escuna.imagem_url = "/new-first.png";
      cms.listeners.forEach(fn => fn());
    });
    expect(cover(screen.container)).toHaveAttribute("src", "/new-first.png");
    expect(screen.getByText("ONX-DEMO-001")).toBeInTheDocument();
  });

  it("shows the booked local departure for each paid tour without applying a legacy cabin cutoff", () => {
    const escuna = {...item("escuna"), departure_at: "2026-12-22T17:00:00Z"};
    const catamara = {...item("catamara"), departure_at: "2026-12-22T20:30:00Z"};
    const paid: PublicVoucher = {...voucher, payment_status: "paid", items: [escuna, catamara]};
    const screen = render(<>
      <VoucherCard voucher={paid} item={escuna} lang="pt" />
      <VoucherCard voucher={paid} item={catamara} lang="pt" />
    </>);
    expect(screen.getByText("14:00")).toBeInTheDocument();
    expect(screen.getByText("17:30")).toBeInTheDocument();
    expect(screen.queryByText(/Cabine|11h20|A confirmar/)).not.toBeInTheDocument();
  });

  it("uses the CMS display order and never requires a static art template", () => {
    cms.tours["quadriciclo-nas-dunas"] = { imagem_url: null, gallery_imagens: ["", "/custom-1.png", "/custom-2.png"] };
    const { container, queryByText } = render(<VoucherCard voucher={voucher} item={item("quadriciclo-nas-dunas", null)} lang="pt" />);
    expect(cover(container)).toHaveAttribute("src", "/custom-1.png");
    expect(queryByText(/Cabine/)).not.toBeInTheDocument();
  });

  it("renders an image-less custom item and recovers if ADM later adds a photo", () => {
    const { container, getByText } = render(<VoucherCard voucher={voucher} item={item("almoco", null)} lang="pt" />);
    expect(cover(container)).toBeNull();
    expect(getByText("almoco-01")).toBeInTheDocument();
    act(() => {
      cms.tours.almoco = { imagem_url: "/lunch.png", gallery_imagens: [] };
      cms.listeners.forEach(fn => fn());
    });
    expect(cover(container)).toHaveAttribute("src", "/lunch.png");
    fireEvent.error(cover(container)!);
    expect(cover(container)).toBeNull();
    expect(getByText("almoco-01")).toBeInTheDocument();
  });

  it.each([
    ["pt", "Pagamento aprovado"], ["es", "Pago aprobado"], ["en", "Payment approved"],
    ["fr", "Paiement approuvé"], ["it", "Pagamento approvato"],
  ] as const)("only displays approval in %s when server status is paid", (lang, label) => {
    const { rerender, queryByText, getByRole } = render(<VoucherCard voucher={voucher} item={item("escuna")} lang={lang} />);
    expect(queryByText(label)).not.toBeInTheDocument();
    rerender(<VoucherCard voucher={{...voucher, payment_status: "pending"}} item={item("escuna")} lang={lang} />);
    expect(getByRole("status")).toHaveAttribute("data-payment-state", "pending");
    rerender(<VoucherCard voucher={{...voucher, payment_status: "paid"}} item={item("escuna")} lang={lang} />);
    expect(getByRole("status")).toHaveTextContent(label);
    expect(queryByText(VOUCHER_COPY[lang].bookingNotice)).not.toBeInTheDocument();
    rerender(<VoucherCard voucher={{...voucher, payment_status: "payment_review"}} item={item("escuna")} lang={lang} />);
    expect(getByRole("status")).toHaveAttribute("data-payment-state", "payment_review");
    expect(queryByText(label)).not.toBeInTheDocument();
    rerender(<VoucherCard voucher={{...voucher, payment_status: "closed"}} item={item("escuna")} lang={lang} />);
    expect(getByRole("status")).toHaveAttribute("data-payment-state", "closed");
    rerender(<VoucherCard voucher={{...voucher, payment_status: "success" as never}} item={item("escuna")} lang={lang} />);
    expect(queryByText(VOUCHER_COPY[lang].bookingNotice)).toBeInTheDocument();
  });

  it.each(["pt", "es", "en", "fr", "it"] as const)("keeps the key details in %s without suggesting cabin for partner tours", lang => {
    const { getByText, queryByText, container } = render(<VoucherCard voucher={voucher} item={item("catamara")} lang={lang} />);
    expect(getByText(`4 ${VOUCHER_COPY[lang].peopleUnit}`)).toBeInTheDocument();
    expect(cover(container)).toBeInTheDocument();
    expect(queryByText(/Cabine/)).not.toBeInTheDocument();
  });
});
