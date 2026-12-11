import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QrPromoBoot } from "@/components/QrPromo";
import { ConfigSection } from "@/components/admin/CmsAdminTab";
import { quoteQr20, readQr20Campaign } from "@/lib/qr20Campaign";
import { applyQrDiscount, loadQrPromo, loadQrPromoForTour, parseQrFromUrl, saveQrPromo, subscribeQrPromo } from "@/lib/qrPromo";
import type { ModalCache } from "@/lib/cmsCache";

const cms = vi.hoisted(() => ({
  row: undefined as ModalCache | undefined,
  prices: { escuna: 90, buggy: 110 } as Record<string, number>,
  listeners: new Set<() => void>(),
  save: vi.fn(async (_value: Partial<ModalCache>) => {}),
}));
vi.mock("@/lib/cmsCache", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/cmsCache")>(),
  getCachedTour: (key: string) => ({ preco: cms.prices[key], ativo: true }),
  getCachedModal: (key: string) => key === "qr20" ? cms.row : undefined,
  isCmsModaisReady: () => true,
  subscribeCmsCache: (cb: () => void) => {
    cms.listeners.add(cb);
    return () => cms.listeners.delete(cb);
  },
}));

vi.mock("@/lib/cms", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/cms")>(),
  useModais: () => ({ data: cms.row ? [cms.row] : [], isPending: false, isError: false }),
  useTours: () => ({ data: Object.entries(cms.prices).map(([key, preco]) => ({ key, preco, ativo: true })) }),
  useUpsertModal: () => ({ mutateAsync: cms.save, isPending: false }),
  useConfig: () => ({ data: {} }),
  useUpsertConfig: () => ({}),
}));

const row = (percentual = 20, tourKeys = ["escuna"], ativo = true, tablePrices = { escuna: 100, buggy: 125 }) =>
  ({ key: "qr20", percentual, ativo, regra: { tourKeys, tablePrices } } as ModalCache);

describe("QR20 campaign", () => {
  beforeEach(() => {
    cms.row = undefined;
    cms.save.mockClear();
    cms.prices = { escuna: 90, buggy: 110 };
    localStorage.clear();
    window.history.replaceState({}, "", "/qr20");
  });
  afterEach(() => {
    cleanup();
    cms.listeners.clear();
    window.history.replaceState({}, "", "/");
  });

  it("parses direct and legacy aliases without implicitly enabling the campaign", () => {
    for (const path of ["/qr20", "/qr20/", "/?promo=qr20", "/?qr=20"]) {
      window.history.replaceState({}, "", path);
      expect(parseQrFromUrl()).toEqual({ campaign: "qr20", percent: 20 });
    }
    saveQrPromo({ campaign: "qr20", percent: 20, activatedAt: "now" });
    expect(loadQrPromo()).toBeNull();
    expect(applyQrDiscount(70, "escuna")).toBe(70);
  });

  it("fails closed for inactive, malformed, or empty campaign rules", () => {
    expect(readQr20Campaign(row(20, ["escuna"], false)).enabled).toBe(false);
    expect(readQr20Campaign(row(20, ["not-a-tour"])).enabled).toBe(false);
    expect(readQr20Campaign(row(-1)).enabled).toBe(false);
  });

  it("applies 20% to the real table price only for eligible tours, even after a CMS change", () => {
    const updated = vi.fn();
    const unsubscribe = subscribeQrPromo(updated);
    cms.row = row();
    cms.listeners.forEach((cb) => cb());
    expect(updated).toHaveBeenCalledTimes(1);

    saveQrPromo({ campaign: "qr20", percent: 20, activatedAt: "now" });
    expect(applyQrDiscount(90, "escuna")).toBe(80);
    expect(loadQrPromoForTour("buggy")).toBeNull();

    cms.row = row(20, ["buggy"]);
    cms.listeners.forEach((cb) => cb());
    expect(applyQrDiscount(90, "escuna")).toBe(90);
    expect(applyQrDiscount(110, "buggy")).toBe(100);
    cms.prices.buggy = 100;
    cms.listeners.forEach((cb) => cb());
    expect(loadQrPromoForTour("buggy")).toBeNull();

    cms.row = undefined;
    cms.listeners.forEach((cb) => cb());
    expect(loadQrPromo()).toBeNull();
    unsubscribe();
  });

  it("keeps QR5 and QR10 on the conventional price, without requiring a table price", () => {
    cms.row = row();
    saveQrPromo({ campaign: "qr5", percent: 5, activatedAt: "now" });
    expect(applyQrDiscount(90, "escuna")).toBe(85.5);
    saveQrPromo({ campaign: "qr10", percent: 10, activatedAt: "now" });
    expect(applyQrDiscount(90, "escuna")).toBe(81);
  });

  it("does not announce a non-saving or invalid offer", () => {
    expect(quoteQr20(100, 90)).toEqual({ tablePrice: 100, finalPrice: 80 });
    expect(quoteQr20(100, 80)).toBeNull();
    expect(quoteQr20(100, 70)).toBeNull();
    expect(quoteQr20(95, 100)).toBeNull();
    expect(quoteQr20(undefined, 90)).toBeNull();
  });

  it("saves the CMS title and message without changing the discount or eligibility", async () => {
    cms.row = { ...row(), titulo_pt: "Título antigo", mensagem_en: "English welcome" };
    const admin = render(<ConfigSection />);
    fireEvent.change(screen.getByLabelText("Título (PT)"), { target: { value: "Bem-vindo à Ônix!" } });
    fireEvent.change(screen.getByLabelText("Mensagem (PT)"), { target: { value: "Seu desconto já está disponível." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar campanha QR20" }));
    });
    expect(cms.save).toHaveBeenCalledWith(expect.objectContaining({
      key: "qr20", percentual: 20, ativo: true, codigo: null,
      titulo_pt: "Bem-vindo à Ônix!", mensagem_pt: "Seu desconto já está disponível.",
      mensagem_en: "English welcome", regra: { tourKeys: ["escuna"], tablePrices: { escuna: 100, buggy: 125 } }
    }));

    const saved = cms.save.mock.calls[0][0];
    cms.row = { ...cms.row, ...saved } as ModalCache;
    admin.unmount();
    render(<BrowserRouter><QrPromoBoot lang="pt" /></BrowserRouter>);
    const dialog = screen.getByRole("dialog", { name: "Bem-vindo à Ônix!" });
    expect(dialog).toHaveTextContent("Seu desconto já está disponível.");
    expect(dialog).toHaveTextContent(/sobre o preço cheio de tabela/i);
    expect(applyQrDiscount(90, "escuna")).toBe(80);
  });

  it("shows only the welcome modal once, then leaves the normal tour selection and discount active", async () => {
    const page = () => (
      <BrowserRouter>
        <QrPromoBoot lang="pt" />
        <a href="/passeios/escuna">Escuna</a>
        <a href="/passeios/buggy">Buggy</a>
      </BrowserRouter>
    );
    const view = render(page());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Escuna" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Buggy" })).toBeVisible();

    await act(async () => {
      cms.row = row();
      cms.listeners.forEach((cb) => cb());
    });
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("20% OFF");
    expect(dialog).toHaveTextContent(/sobre o preço cheio de tabela/i);
    expect(dialog.querySelector("a")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Escuna" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Buggy" })).toBeVisible();
    expect(applyQrDiscount(90, "escuna")).toBe(80);
    expect(applyQrDiscount(110, "buggy")).toBe(110);

    view.unmount();
    render(page());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
