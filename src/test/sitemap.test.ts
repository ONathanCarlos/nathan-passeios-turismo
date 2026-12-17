import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const xml = readFileSync("public/sitemap.xml", "utf8");
const sitemap = new DOMParser().parseFromString(xml, "application/xml");
const urls = Array.from(sitemap.getElementsByTagName("loc"), (node) => new URL(node.textContent!));

describe("public sitemap", () => {
  it("contains valid XML and unique URLs on the official domain", () => {
    expect(sitemap.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(sitemap.documentElement.namespaceURI).toBe("http://www.sitemaps.org/schemas/sitemap/0.9");
    expect(urls.length).toBeGreaterThan(0);
    expect(new Set(urls.map(String)).size).toBe(urls.length);
    for (const url of urls) {
      expect(url.origin).toBe("https://onixturismobuzios.com.br");
      expect(url.search).toBe("");
      expect(url.hash).toBe("");
    }
  });

  it("includes the public pages and currently active tour and package details only", () => {
    const paths = ["/", "/passeios", "/pacotes", "/sobre-nos", "/calendario-cruzeiros-2026-2027", "/termos-de-uso"];
    const tours = ["almoco", "arraial", "buggy", "cabofrio", "catamara", "escuna", "jardineira", "lancha", "mergulho"];
    const packages = ["brigitte_bardot", "buggy_food", "buzios_paradise", "dive_drive", "mar_terra", "perfeicao_buzios"];
    expect(urls.map((url) => url.pathname).sort()).toEqual([
      ...paths, ...tours.map((key) => `/passeios/${key}`), ...packages.map((key) => `/pacotes/${key}`),
    ].sort());
  });

  it("excludes administration, vouchers, booking and promotional URLs", () => {
    for (const url of urls) {
      expect(url.pathname).not.toMatch(/^\/(admin|v|vouchers|qr[^/]*)(\/|$)/);
      expect(url.pathname).not.toContain("/reserva");
      expect(url.pathname).not.toContain(":");
    }
  });

  it("does not invent page modification dates", () => {
    expect(sitemap.getElementsByTagName("lastmod")).toHaveLength(0);
  });

  it("advertises the sitemap and preserves private exclusions for every crawler group", () => {
    const robots = readFileSync("public/robots.txt", "utf8");
    expect(robots).toContain("Sitemap: https://onixturismobuzios.com.br/sitemap.xml");
    const groups = robots.split(/User-agent:/).slice(1);
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) {
      expect(group).toContain("Disallow: /admin");
      expect(group).toContain("Disallow: /v\n");
      expect(group).toContain("Disallow: /vouchers");
      expect(group).not.toMatch(/Disallow: \/\s*$/m);
    }
  });
});