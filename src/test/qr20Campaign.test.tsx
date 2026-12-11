import { act, cleanup, render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QrPromoBoot } from "@/components/QrPromo";
import { Qr20Banner } from "@/components/Qr20Banner";
import { quoteQr20, readQr20Campaign } from "@/lib/qr20Campaign";
import { applyQrDiscount, loadQrPromo, loadQrPromoForTour, parseQrFromUrl, saveQrPromo, subscribeQrPromo } from "@/lib/qrPromo";
import type { ModalCache } from "@/lib/cmsCache";

const cms = vi.hoisted(() => ({
  row: undefined as ModalCache | undefined,
  prices: { escuna: 90, buggy: 110 } as Record<string, number>,
  listeners: new Set<() => void>(),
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

const row = (percentual = 20, tourKeys = ["escuna"], ativo = true, tablePrices = { escuna: 100, buggy: 125 }) =>
  ({ key: "qr20", percentual, ativo, regra: { tourKeys, tablePrices } } as ModalCache);

describe("QR20 campaign", () => {
  beforeEach(() => {
    cms.row = undefined;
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

  it("opens the welcome modal only after CMS activates the route and shows only eligible links", async () => {
    const page = render(<BrowserRouter><QrPromoBoot lang="pt" /><Qr20Banner lang="pt" tourNames={{}} /></BrowserRouter>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/campanha não está ativa/i)).toBeInTheDocument();
    await act(async () => {
      cms.row = row();
      cms.listeners.forEach((cb) => cb());
    });
    page.rerender(<BrowserRouter><QrPromoBoot lang="pt" /><Qr20Banner lang="pt" tourNames={{}} /></BrowserRouter>);
    expect(screen.getByRole("dialog")).toHaveTextContent("20% OFF");
    expect(screen.getByRole("dialog")).toHaveTextContent(/sobre o preço cheio de tabela/i);
    expect(screen.getByRole("link", { name: "Escuna", hidden: true })).toHaveAttribute("href", "/passeios/escuna");
    expect(screen.queryByRole("link", { name: "Buggy", hidden: true })).not.toBeInTheDocument();
  });
});
