import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { SummaryOutput } from "@/components/SummaryOutput";
import { ReservasSection } from "@/components/admin/sections/ReservasSection";
import { CABIN_ROUTE_URL, GOOGLE_REVIEW_URL, googleReviewWhatsApp, hasCabinCheckIn } from "@/lib/onixGoogle";
import SobreNos from "@/pages/SobreNos";
import { saveLang } from "@/lib/i18n";

vi.mock("@/components/PublicSiteHeader", () => ({ PublicSiteHeader: () => null }));
vi.mock("@/lib/cmsCache", () => ({ getCachedConfig: () => undefined }));
vi.mock("@/lib/db", () => ({
  fetchReservas: vi.fn().mockResolvedValue([
    { id: "1", nome: "Cliente Teste", telefone: "5522991234567", status: "concluida", data_viagem: "2026-01-07", destino: "Escuna" },
    { id: "2", nome: "Outro Teste", telefone: "5522991234568", status: "pendente", data_viagem: "2026-01-07", destino: "Escuna" },
  ]),
  updateReservaStatus: vi.fn(),
}));

describe("Cabine 03", () => {
  it("aplica as exceções individuais e as de pacotes", () => {
    expect(hasCabinCheckIn("escuna")).toBe(true);
    for (const key of ["cabofrio", "jardineira", "catamara", "arraial"]) {
      expect(hasCabinCheckIn(key)).toBe(false);
    }
    expect(hasCabinCheckIn(undefined, ["catamara", "cabofrio", "jardineira", "arraial"])).toBe(false);
    expect(hasCabinCheckIn("lancha")).toBe(false);
    expect(hasCabinCheckIn(undefined, ["arraial", "lancha"])).toBe(false);
    expect(hasCabinCheckIn(undefined, ["escuna", "arraial"])).toBe(true);
    expect(hasCabinCheckIn("tour-desconhecido")).toBe(false);
  });

  it.each([["pt", "Como chegar à Cabine 03"], ["es", "Cómo llegar a la Cabine 03"]] as const)(
    "mostra rota e 11h20 no resumo em %s e mantém o WhatsApp",
    (lang, name) => {
      render(<SummaryOutput text="Reserva de teste" rows={[]} tourTitle="Escuna" lang={lang} cabinCheckIn onReset={vi.fn()} />);
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", CABIN_ROUTE_URL);
      expect(screen.getByText(/11h20/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", expect.stringContaining("Reserva%20de%20teste"));
    },
  );

  it("identifica o trecho com check-in em um pacote misto", () => {
    render(<SummaryOutput text="Reserva de teste" rows={[]} tourTitle="Pacote misto" lang="pt" cabinCheckIn cabinTourNames={["Passeio de Escuna"]} onReset={vi.fn()} />);
    const route = screen.getByRole("link", { name: "Como chegar à Cabine 03" });
    expect(within(route.parentElement!).getByText("Passeio de Escuna")).toBeInTheDocument();
  });

  it("não apresenta a cabine no resumo de passeio com outro check-in", () => {
    render(<SummaryOutput text="Reserva de teste" rows={[]} tourTitle="Arraial" lang="pt" onReset={vi.fn()} />);
    expect(screen.queryByText(/Cabine 03/)).not.toBeInTheDocument();
  });

  it("oferece rota junto ao botão de contato em Sobre nós", () => {
    saveLang("pt");
    render(<MemoryRouter><SobreNos /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Como chegar à Cabine 03" })).toHaveAttribute("href", CABIN_ROUTE_URL);
    expect(screen.getByRole("link", { name: "Falar com a equipe" })).toBeInTheDocument();
  });
});

describe("pedido manual de avaliação no ADM", () => {
  it("não oferece o link para passeio futuro em Búzios, pendente ou sem número", () => {
    const now = new Date("2026-12-16T01:00:00Z"); // 15/12 em Búzios
    expect(googleReviewWhatsApp("5522991234567", "2026-12-16", true, undefined, undefined, now)).toBeNull();
    expect(googleReviewWhatsApp("5522991234567", "2026-12-15", false, undefined, undefined, now)).toBeNull();
    expect(googleReviewWhatsApp("", "2026-12-15", true, undefined, undefined, now)).toBeNull();
    expect(googleReviewWhatsApp("5522991234567", null, true, undefined, undefined, now)).toBeNull();
    expect(googleReviewWhatsApp("5522991234567", "2026-12-15", true, undefined, undefined, now)).not.toBeNull();
  });

  it.each([
    ["+55 44 99123-4567", "Oi Ana!", "com a reserva"],
    ["+56 9 1234 5678", "¡Hola, Ana!", "reservar con nosotros"],
    ["54 9 11 2345 6789", "¡Hola, Ana!", "reservar con nosotros"],
    ["0044 7700 900123", "Hi, Ana!", "booking with us"],
    ["+33 6 12 34 56 78", "Bonjour Ana !", "la réservation"],
    ["+39 333 123 4567", "Ciao Ana!", "prenotare con noi"],
    ["+1 809 555 0123", "¡Hola, Ana!", "reservar con nosotros"],
    ["+1 202 555 0123", "Hi, Ana!", "booking with us"],
    ["+49 151 1234 5678", "Oi Ana!", "com a reserva"],
  ])("sugere o idioma para %s e inclui o pacote", (phone, greeting, booking) => {
    const href = googleReviewWhatsApp(phone, "2026-01-07", true, "Ana Teste", "Escuna + Almoço");
    const url = new URL(href!);
    expect(url.pathname).toBe("/" + phone.replace(/\D/g, "").replace(/^00/, ""));
    const draft = url.searchParams.get("text");
    expect(draft).toContain(greeting);
    expect(draft).toContain(booking);
    expect(draft).toContain("Escuna + Almoço");
    expect(draft).toContain(GOOGLE_REVIEW_URL);
    expect(draft).not.toContain("Ana Teste");
  });

  it("não deixa variável no cumprimento quando o nome está vazio", () => {
    const url = googleReviewWhatsApp("5522991234567", "2026-01-07", true, "  ");
    expect(new URL(url!).searchParams.get("text")).toMatch(/^Oi! 😊 Aqui é o Nathan/);
  });

  it("mostra o link na reserva concluída e abre o rascunho com o endereço oficial", async () => {
    render(<QueryClientProvider client={new QueryClient()}><ReservasSection /></QueryClientProvider>);
    const action = await screen.findByRole("link", { name: "Pedir avaliação no Google" });
    const url = new URL(action.getAttribute("href")!);
    expect(url.origin + url.pathname).toBe("https://wa.me/5522991234567");
    const draft = url.searchParams.get("text");
    expect(draft).toBe(
      `Oi Cliente! 😊 Aqui é o Nathan, tudo bem?

Como foi sua experiência no passeio “Escuna” e com a reserva? 🌊☀️

Leva só 1 minutinho pra contar o que você achou.

👉 AVALIE AQUI:
${GOOGLE_REVIEW_URL}

Valeu por confiar na gente! ❤️`,
    );
    const pending = screen.getByText("Outro").closest("tr")!;
    expect(within(pending).queryByRole("link")).not.toBeInTheDocument();
  });
});
