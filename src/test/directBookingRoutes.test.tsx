import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Index from "@/pages/Index";
import { parseQrFromUrl } from "@/lib/qrPromo";

vi.mock("@/lib/cms", async (original) => ({
  ...await original<typeof import("@/lib/cms")>(),
  useTours: () => ({ data: [{ key: "almoco", ativo: true }, { key: "custom", ativo: true }] }),
}));
vi.mock("@/lib/adminAuth", async (original) => ({
  ...await original<typeof import("@/lib/adminAuth")>(),
  useIsAdmin: () => true,
}));
vi.mock("@/components/TourDetails", () => ({
  TourDetails: ({ onBook }: { onBook: () => void }) => <button onClick={onBook}>Reservar passeio</button>,
}));
vi.mock("@/components/StandardForm", () => ({
  StandardForm: ({ tourKey, onBack }: { tourKey: string; onBack: () => void }) => (
    <div>Formulário {tourKey}<button onClick={onBack}>Voltar do formulário</button></div>
  ),
}));
vi.mock("@/components/CmsTourDetails", () => ({
  CmsTourDetails: ({ tour, bookingOpen }: { tour: { key: string }; bookingOpen: boolean }) => (
    <div>{bookingOpen ? "Reserva CMS" : "Detalhes CMS"} {tour.key}</div>
  ),
}));

function LocationProbe() {
  const loc = useLocation();
  const navigate = useNavigate();
  return <><output data-testid="url">{loc.pathname}{loc.search}</output><button onClick={() => navigate(-1)}>Voltar navegador</button></>;
}

function open(path: string) {
  return render(<MemoryRouter initialEntries={[path]}>
    <LocationProbe />
    <Routes>
      <Route path="/passeios/:tourKey" element={<Index />} />
      <Route path="/passeios/:tourKey/:promoCode" element={<Index />} />
      <Route path="/passeios/:tourKey/reserva" element={<Index bookingRoute />} />
      <Route path="/passeios/:tourKey/:promoCode/reserva" element={<Index bookingRoute />} />
    </Routes>
  </MemoryRouter>);
}

describe("links diretos de reserva", () => {
  beforeEach(() => vi.stubGlobal("scrollTo", vi.fn()));
  it.each(["escuna", "arraial", "buggy", "cabofrio", "jardineira", "catamara", "mergulho", "lancha"])(
    "abre direto o formulário de %s", (key) => {
      open(`/passeios/${key}/reserva`);
      expect(screen.getByText(`Formulário ${key}`)).toBeInTheDocument();
    },
  );
  it("volta aos detalhes ao entrar por link direto", () => {
    open("/passeios/escuna/reserva?utm_source=whatsapp");
    fireEvent.click(screen.getByRole("button", { name: "Voltar do formulário" }));
    expect(screen.getByTestId("url")).toHaveTextContent("/passeios/escuna?utm_source=whatsapp");
    expect(screen.getByRole("button", { name: "Reservar passeio" })).toBeInTheDocument();
  });
  it("muda a URL ao reservar e permite voltar pelo navegador", () => {
    open("/passeios/escuna/qr5?utm_source=card");
    fireEvent.click(screen.getByRole("button", { name: "Reservar passeio" }));
    expect(screen.getByTestId("url")).toHaveTextContent("/passeios/escuna/qr5/reserva?utm_source=card");
    fireEvent.click(screen.getByRole("button", { name: "Voltar navegador" }));
    expect(screen.getByRole("button", { name: "Reservar passeio" })).toBeInTheDocument();
  });
  it.each(["/passeios/almoco/reserva", "/passeios/almoco?reservar=1"])("abre a reserva do CMS em %s", (path) => {
    open(path);
    expect(screen.getByText("Reserva CMS almoco")).toBeInTheDocument();
  });
  it("preserva o QR específico ao compartilhar o formulário", () => {
    window.history.replaceState(null, "", "/passeios/escuna/qr5/reserva");
    try {
      expect(parseQrFromUrl()).toMatchObject({ tourKey: "escuna", percent: 5 });
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });
});
