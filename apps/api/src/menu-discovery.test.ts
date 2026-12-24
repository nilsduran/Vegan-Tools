import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "93.184.216.34", family: 4 }],
}));

import { WebsiteMenuDiscoverer } from "./menu-discovery.js";

describe("website menu discovery", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("follows a menu page and extracts its embedded PDF", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === "/") {
        return new Response(
          '<a href="/carta/">Carta</a>',
          { headers: { "Content-Type": "text/html" } },
        );
      }
      if (url.pathname === "/carta/") {
        return new Response(
          '<iframe src="/cartas/CartaGastronomiaELTRAPIO.pdf"></iframe>',
          { headers: { "Content-Type": "text/html" } },
        );
      }
      if (url.pathname === "/cartas/CartaGastronomiaELTRAPIO.pdf") {
        return new Response(
          new Uint8Array([37, 80, 68, 70]),
          { headers: { "Content-Type": "application/pdf" } },
        );
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await new WebsiteMenuDiscoverer().discover(
      "https://restauranteeltrapio.com/",
    );

    expect(result.sourceUrl).toBe(
      "https://restauranteeltrapio.com/cartas/CartaGastronomiaELTRAPIO.pdf",
    );
    expect(result.upload.mimetype).toBe("application/pdf");
  });

  it("extracts menu dishes embedded in JSON/script templates (e.g. SPAs or Handlebars)", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === "/la-carta") {
        return new Response(
          `<!doctype html><html><head>
          <script>
            window.handlebarOptions = {
              content: "<p><b>Primeros</b></p><p>Mejillones al vapor</p><p>Crema de calabaza</p><p>Esp\\u00e1rragos con romescu</p><p><b>Arroces</b></p><p>Paella de verduras 14\\u20ac</p><p>Paella de ceps 16\\u20ac</p><p>Arroz socorrat 15\\u20ac</p>"
            };
          </script>
          </head><body><div id="init-handlebars"></div></body></html>`,
          { headers: { "Content-Type": "text/html" } },
        );
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await new WebsiteMenuDiscoverer().discover("https://elnoidalcoi.com/la-carta");
    const extractedText = result.upload.buffer.toString("utf8");

    expect(extractedText).toContain("Mejillones al vapor");
    expect(extractedText).toContain("Espárragos con romescu");
    expect(extractedText).toContain("Paella de verduras");
    expect(result.sourceUrl).toBe("https://elnoidalcoi.com/la-carta");
  });

  it("discovers links embedded in script tags from the homepage to menu pages", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === "/") {
        return new Response(
          `<!doctype html><html><head>
          <script>
            window.sw2 = {
              menu: [{ "title": "La Carta", "href": "\\/la-carta" }]
            };
          </script>
          </head><body><div id="root">Home</div></body></html>`,
          { headers: { "Content-Type": "text/html" } },
        );
      }
      if (url.pathname === "/la-carta") {
        return new Response(
          `<!doctype html><html><head>
          <script>
            window.handlebarOptions = {
              dishes: "<p><b>Platos</b></p><p>Paella de verduras 14€</p><p>Crema de verduras 8€</p><p>Tarta tatin 6€</p>"
            };
          </script>
          </head><body></body></html>`,
          { headers: { "Content-Type": "text/html" } },
        );
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await new WebsiteMenuDiscoverer().discover("https://elnoidalcoi.com/");
    const extractedText = result.upload.buffer.toString("utf8");

    expect(extractedText).toContain("Paella de verduras");
    expect(result.sourceUrl).toBe("https://elnoidalcoi.com/la-carta");
  });
});

describe("choosing the menu page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const dishes = (count: number) => Array.from({ length: count }, (_, index) => `<p>Plat ${index} ${index + 5},50 €</p>`).join("");
  function site(pages: Record<string, string>) {
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      const body = pages[url.href] ?? pages[url.pathname];
      return new Response(body ?? "not found", { status: body ? 200 : 404, headers: { "Content-Type": "text/html" } });
    }));
  }
  const sourceOf = async (address: string) => (await new WebsiteMenuDiscoverer().discover(address)).sourceUrl;

  it("does not take the version numbers of a site builder for prices", async () => {
    const versions = Array.from({ length: 30 }, (_, index) => `"^1.${index}.10","menu widget 1.${index}.0"`).join(",");
    site({
      "/": `<p>Carta, menu, tapes, postres i begudes</p><a href="/carta">Carta</a><script>var menu = [${versions}]</script>`,
      "/carta": dishes(12),
    });
    expect(await sourceOf("https://example.com/")).toBe("https://example.com/carta");
  });

  it("prefers the menu page to a front page that shows a few dishes", async () => {
    site({ "/": `${dishes(9)}<a href="/menu">Menu</a>`, "/menu": dishes(40) });
    expect(await sourceOf("https://example.com/")).toBe("https://example.com/menu");
  });

  it("reads the page it was given inside a portal, not another restaurant's", async () => {
    site({
      "/restaurants/un": `<p>Carta: tapes, pizza, pasta, postres, begudes, vins, ramen, sushi, tofu, curry</p><a href="/restaurants/dos/menu">Menu</a>`,
      "/restaurants/dos/menu": dishes(40),
    });
    expect(await sourceOf("https://portal.example/restaurants/un")).toBe("https://portal.example/restaurants/un");
  });

  it("does not leave the restaurant's website for an article", async () => {
    site({
      "/": `<p>Menu, tapas, pizza, postres i begudes al centre de la ciutat. Obrim cada dia de dimarts a diumenge, migdia i vespre.</p><a href="https://magazine.example/food-guide">Food guide: the best menu</a>`,
      "https://magazine.example/food-guide": dishes(40),
    });
    expect(await sourceOf("https://example.com/")).toBe("https://example.com/");
  });

  it("does not accept an almost empty page because of its address", async () => {
    site({ "/": "<p>Hola</p>", "/la-carta": "<p>Aquesta pàgina no existeix. Torna a l'inici per continuar navegant pel nostre web, gràcies per la visita.</p>" });
    await expect(sourceOf("https://example.com/")).rejects.toThrow("No readable menu");
  });
});

describe("countPrices", () => {
  it("counts prices as menus write them", async () => {
    const { countPrices } = await import("./menu-discovery.js");
    expect(countPrices("Croquetes 8,8\nHummus 6,50 €\nPizza €12\nRamen 14€\nSoup £7.50\nTacos $9")).toBe(6);
  });

  it("ignores versions, links, percentages and dates", async () => {
    const { countPrices } = await import("./menu-discovery.js");
    expect(countPrices("^1.49.3 v2.10 ^0.44.0 /umd/1.48.0/x.js 4,6 % 12.10.2026 08.30-17 Pizza2.50x")).toBe(0);
  });
});

describe("metaRefreshTarget", () => {
  it("follows a page that only redirects with a meta refresh", async () => {
    const { metaRefreshTarget } = await import("./menu-discovery.js");
    const base = new URL("https://pos.do/ca/barcelona/restaurant/x");
    const html = `<html><head><meta http-equiv="refresh" content="0;url='https://pos.do/ca/barcelona/restaurant/x?v=1'" /></head></html>`;
    expect(metaRefreshTarget(html, base)?.href).toBe("https://pos.do/ca/barcelona/restaurant/x?v=1");
    expect(metaRefreshTarget(`<meta http-equiv="refresh" content="30">`, base)).toBeUndefined();
    expect(metaRefreshTarget(`<meta http-equiv="refresh" content="0;url=javascript:alert(1)">`, base)).toBeUndefined();
  });
});
