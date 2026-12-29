import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "93.184.216.34", family: 4 }],
}));

import { extractOpeningHoursFromHtml, MenuDiscoveryError, menuImageUrls, WebsiteMenuDiscoverer } from "./menu-discovery.js";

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

  it("prefers the menu in Catalan when the website has it", async () => {
    const dishes = (word: string) => `<p>${word}: hummus 6,00 € · pizza 12,00 € · curry 11,00 € · tofu 9,00 €</p>`;
    const pages: Record<string, string> = {
      "/": '<a href="/es/carta">Carta</a>',
      "/es/carta": `<link rel="alternate" hreflang="ca" href="/ca/carta">${dishes("La carta en castellano")}`,
      "/ca/carta": dishes("La carta en català"),
      "/es/platos": `<a href="/ca/">CAT</a>${dishes("La carta en castellano")}`,
      "/ca/": "<p>Benvinguts</p>",
    };
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const page = pages[new URL(String(input)).pathname];
      return page ? new Response(page, { headers: { "Content-Type": "text/html" } }) : new Response("", { status: 404 });
    }));
    expect((await new WebsiteMenuDiscoverer().discover("https://prova.example/")).sourceUrl).toBe("https://prova.example/ca/carta");
    // The front page in Catalan is not the menu.
    expect((await new WebsiteMenuDiscoverer().discover("https://prova.example/es/platos")).sourceUrl).toBe("https://prova.example/es/platos");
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

  it("reads the dishes that a page keeps as data, each with its own price", async () => {
    const { extractVisibleText } = await import("./menu-discovery.js");
    const products = Object.fromEntries(Array.from({ length: 10 }, (_, index) =>
      [`wc:${index}`, { name: [`MOCHI ${index}`], price: `${index + 1},50 \u20ac`, description: index ? "" : "Amb coco" }]));
    const page = (data: unknown) => `<p>Nuestra carta</p><script type="application/json">${JSON.stringify(data)}</script>`;
    const text = extractVisibleText(page({ products }));
    expect(text).toContain("MOCHI 0 1,50 €\nAmb coco\nMOCHI 1 2,50 €");
    expect(text.match(/2,50 €/g)).toHaveLength(1);
    const shown = extractVisibleText(`<p>Mochi 0</p><p>1,5 €</p><p>Mochi 1 gran 4 €</p>${page({ products })}`);
    expect(shown).not.toContain("MOCHI 0 1,50 €");
    expect(shown).toContain("MOCHI 1 2,50 €");
    // A few products are a shop window, and a number in cents is not a price in euros.
    expect(extractVisibleText(page([{ name: "Samarreta", price: 15 }]))).not.toContain("Samarreta");
    expect(extractVisibleText(page(Array.from({ length: 9 }, (_, index) => ({ name: `Plat ${index}`, price: 1250 }))))).not.toContain("1250");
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

  it("goes from the page that introduces a restaurant to its whole menu, right below it", async () => {
    site({
      "/barcelona/un": `<p>Carta, plats, tapes, postres i begudes: 58 plats</p>${dishes(9)}<a href="/barcelona/dos/menu">Un altre</a><a href="/barcelona/un/menu">Carta completa</a>`,
      "/barcelona/un/menu": dishes(40),
      "/barcelona/dos/menu": dishes(80),
    });
    expect(await sourceOf("https://portal.example/barcelona/un")).toBe("https://portal.example/barcelona/un/menu");
    // When that page has nothing, the one that was given is still good.
    site({ "/barcelona/un": `${dishes(9)}<a href="/barcelona/un/menu">Carta</a>`, "/barcelona/un/menu": "<p>Properament</p>" });
    expect(await sourceOf("https://portal.example/barcelona/un")).toBe("https://portal.example/barcelona/un");
  });

  it("opens the PDF of a menu page that shows no prices, and only that site's", async () => {
    const page = (pdf: string) => `<p>La nostra carta: ramen, gyozas, postres, begudes, tapes, pizza, curry, tofu, vins i plats</p><a href="${pdf}">Veure carta</a>`;
    const pdf = (address: string) => vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) =>
      String(input).endsWith(".pdf")
        ? new Response(new Uint8Array([37, 80, 68, 70]), { headers: { "Content-Type": "application/pdf" } })
        : new Response(page(address), { headers: { "Content-Type": "text/html" } })));
    pdf("/s/CARTA-OK.pdf");
    expect(await sourceOf("https://example.com/cenas")).toBe("https://example.com/s/CARTA-OK.pdf");
    for (const other of ["https://another.example/carta.pdf", "/s/carta-alergenos.pdf", "/s/Carta_vinos.pdf"]) {
      pdf(other);
      expect(await sourceOf("https://example.com/cenas")).toBe("https://example.com/cenas");
    }
  });

  describe("with a menu for one day, for groups or only of drinks", () => {
    const isPdf = "%PDF";
    function siteWithPdfs(pages: Record<string, string>) {
      vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
        const body = pages[decodeURIComponent(new URL(String(input)).pathname)];
        const type = body === isPdf ? "application/pdf" : "text/html";
        return new Response(body ?? "not found", { status: body ? 200 : 404, headers: { "Content-Type": type } });
      }));
    }
    const special = `<p>Menú de Nadal</p><a href="/uploads/1794.pdf">Menú de Nadal</a>`;

    it("prefers the menu of every day", async () => {
      siteWithPdfs({
        "/": `<a href="/ca/menus-especials">Menús especials</a><a href="/ca/menjar">Menjar</a>`,
        "/ca/menus-especials": special, "/uploads/1794.pdf": isPdf, "/ca/menjar": dishes(30),
      });
      expect(await sourceOf("https://example.com/")).toBe("https://example.com/ca/menjar");
      for (const other of ["Carta-Cap-dany-2027", "Menu_San_Valentín", "Soho-NYE-2026", "menu-grupos", "kids-menu", "winelist_web", "carta-vinos", "AVIS_LEGAL", "MENU-MIGDIA-CAT", "menú-del-día", "lunch-menu"]) {
        siteWithPdfs({ "/": `<a href="/${other}.pdf">Menu carta</a><a href="/carta">Carta</a>`, [`/${other}.pdf`]: isPdf, "/carta": dishes(30) });
        expect(await sourceOf("https://example.com/")).toBe("https://example.com/carta");
      }
    });

    it("goes to «Cartas» before «Menús», and does not take the words of a cookie notice for pages", async () => {
      const cookies = `<script>var c = [{"slug":"necessary"},{"slug":"functional"},{"slug":"analytics"}]</script>`;
      siteWithPdfs({
        "/": `<a href="/menus/">Menús</a><a href="/cartas/">Cartas</a>${cookies}`,
        "/menus/": `<p>Menús de grup, des de 45 € per persona</p><a href="/grupos.pdf">Grupos</a>${cookies}`,
        "/cartas/": `<a href="/f/2.pdf">Descargar</a>${cookies}`, "/f/2.pdf": isPdf, "/grupos.pdf": isPdf,
      });
      expect(await sourceOf("https://example.com/")).toBe("https://example.com/f/2.pdf");
      const opened = vi.mocked(fetch).mock.calls.map(([url]) => new URL(String(url)).pathname);
      expect(opened[1]).toBe("/cartas/");
      expect(opened.filter((path) => /necessary|functional|analytics/.test(path))).toEqual([]);
    });

    it("knows it by the words of the link when the PDF has a number for a name", async () => {
      siteWithPdfs({ "/": `<a href="/f/1.pdf">Menú de Nadal, carta especial</a><a href="/f/2.pdf">Carta</a>`, "/f/1.pdf": isPdf, "/f/2.pdf": isPdf });
      expect(await sourceOf("https://example.com/")).toBe("https://example.com/f/2.pdf");
    });

    it("does not take the catering or company menu when a link says so, whatever its address", async () => {
      siteWithPdfs({
        "/": `<a href="/menu">Catering i empreses</a><a href="/dinars">Dinars d'empresa</a><a href="/carta">Carta</a>`,
        "/menu": dishes(30), "/dinars": dishes(30), "/carta": dishes(30),
      });
      expect(await sourceOf("https://example.com/")).toBe("https://example.com/carta");
    });

    it("does not take other menus for one of those", async () => {
      for (const usual of ["especialitats-carta", "Grand-menu_foods_drink", "menu-nadalia", "carta-regaliz", "lunch-and-dinner", "carta-migdia-nit"]) {
        siteWithPdfs({ "/": `<a href="/menu/${usual}.pdf">Menu</a><a href="/other/x.pdf">x</a>`, [`/menu/${usual}.pdf`]: isPdf, "/other/x.pdf": isPdf });
        expect(await sourceOf("https://example.com/")).toBe(`https://example.com/menu/${usual}.pdf`);
      }
    });

    it("reads it when there is nothing else, or when it is what was asked for", async () => {
      siteWithPdfs({ "/": `<a href="/menus-especials">Menús</a>`, "/menus-especials": special, "/uploads/1794.pdf": isPdf });
      expect(await sourceOf("https://example.com/")).toBe("https://example.com/uploads/1794.pdf");
      siteWithPdfs({ "/menus-especials": `${special}<a href="/menjar">Menjar</a>`, "/uploads/1794.pdf": isPdf, "/menjar": dishes(30) });
      expect(await sourceOf("https://example.com/menus-especials")).toBe("https://example.com/uploads/1794.pdf");
    });
  });

  it("follows the page for ordering online, where the dishes are", async () => {
    site({ "/": '<p>Benvinguts</p><a href="/product">Pedido online</a><a href="/our_service">Servicios</a>', "/product": dishes(12) });
    expect(await sourceOf("https://example.com/")).toBe("https://example.com/product");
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

describe("a page of links", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const prices = Array.from({ length: 12 }, (_, index) => `<p>Plat ${index} ${index + 5},50 €</p>`).join("");
  const service = `<a href="https://linktr.ee/blog/menu-ideas">Menu ideas</a><a href="https://linktr.ee/other">@other</a>
    <script>{"url":"/blog/food-menu"}</script>`;
  function web(pages: Record<string, string>) {
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const body = pages[String(input)];
      return new Response(body ?? "not found", { status: body ? 200 : 404, headers: { "Content-Type": "text/html" } });
    }));
  }
  const discover = (address: string) => new WebsiteMenuDiscoverer().discover(address);

  it("goes to the restaurant's menu, and not to the articles of the service", async () => {
    web({
      "https://linktr.ee/canprova": `<a href="https://instagram.com/canprova">Instagram</a><a href="https://example.com/c/1">Carta</a>${service}${prices}`,
      "https://linktr.ee/blog/menu-ideas": prices, "https://linktr.ee/blog/food-menu": prices, "https://linktr.ee/menu": prices,
      "https://example.com/c/1": prices,
      "https://example.com/": `<a href="https://linktr.ee/canprova">Menu</a>`,
    });
    expect((await discover("https://linktr.ee/canprova")).sourceUrl).toBe("https://example.com/c/1");
    expect((await discover("https://example.com/")).sourceUrl).toBe("https://example.com/c/1");
  });

  it("finds nothing when no link is for the menu", async () => {
    web({
      "https://linktr.ee/canprova": `<a href="https://instagram.com/canprova">Instagram</a>${service}${prices}`,
      "https://linktr.ee/blog/menu-ideas": prices, "https://linktr.ee/blog/food-menu": prices, "https://linktr.ee/menu": prices,
    });
    await expect(discover("https://linktr.ee/canprova")).rejects.toThrow("No readable menu page");
  });
});

describe("a menu with a page for each section", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const dishes = (name: string, count = 8) => Array.from({ length: count }, (_, index) => `<p>${name} ${index} ${index + 5},50 €</p>`).join("");
  const nav = ["entrants", "paelles", "postres", "vins"].map((name) => `<a href="ca/carta/${name}.html">${name}</a>`).join("");
  const page = (body: string) => `<head><base href="https://example.com"></head>${nav}<a href="es/carta.html">es</a>${body}`;
  const pages: Record<string, string> = {
    "/ca/carta.html": page(dishes("Entrant")), "/ca/carta/entrants.html": page(dishes("Entrant")),
    "/ca/carta/paelles.html": page(dishes("Paella")), "/ca/carta/postres.html": page(dishes("Postre", 4)), "/ca/carta/vins.html": page(dishes("Vi")),
  };
  async function read(site: Record<string, string>) {
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const body = site[new URL(String(input)).pathname];
      return new Response(body ?? "not found", { status: body ? 200 : 404, headers: { "Content-Type": "text/html" } });
    }));
    const { upload, incomplete } = await new WebsiteMenuDiscoverer().discover("https://example.com/ca/carta.html");
    return { text: upload.buffer.toString("utf8"), incomplete };
  }

  it("reads them all, each once, and not the wines", async () => {
    const { text, incomplete } = await read(pages);
    expect(incomplete).toBeUndefined();
    expect(text).toContain("Paella 7");
    expect(text).toContain("Postre 3");
    expect(text.match(/Entrant 0/g)).toHaveLength(1);
    expect(text).not.toContain("Vi 0");
  });

  it("says that it is incomplete when one cannot be opened", async () => {
    const { "/ca/carta/postres.html": _, ...without } = pages;
    const { text, incomplete } = await read(without);
    expect(text).toContain("Paella 7");
    expect(incomplete).toBe(true);
  });
});

describe("a menu without prices", () => {
  it("is read before the front page, but an article about it is not", async () => {
    const list = Array.from({ length: 30 }, (_, index) => `<p>Ramen ${index} amb brou de verdures i tofu</p>`).join("");
    const front = `<h1>Can Prova</h1><p>Ramen, tofu, sushi, curry, noodles, hummus, falafel, carta, menu, postres</p><p>Ramen 9,50 €</p><p>Curry 9,50 €</p><p>Sushi 9,50 €</p>`;
    const site = (pages: Record<string, string>) => vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const body = pages[new URL(String(input)).pathname];
      return new Response(body ?? "not found", { status: body ? 200 : 404, headers: { "Content-Type": "text/html" } });
    }));
    site({ "/": front, "/carta": list });
    expect((await new WebsiteMenuDiscoverer().discover("https://example.com/")).sourceUrl).toBe("https://example.com/carta");
    site({ "/": `${front}<a href="/news/a-note-on-our-winter-menu">News</a>`, "/news/a-note-on-our-winter-menu": list });
    expect((await new WebsiteMenuDiscoverer().discover("https://example.com/")).sourceUrl).toBe("https://example.com/");
    vi.unstubAllGlobals();
  });
});

describe("countPrices", () => {
  it("counts prices as menus write them", async () => {
    const { countPrices } = await import("./menu-discovery.js");
    expect(countPrices("Croquetes 8,8\nHummus 6,50 €\nPizza €12\nRamen 14€\nSoup £7.50\nTacos $9")).toBe(6);
  });

  it("ignores opening hours, and not a range of prices", async () => {
    const { countPrices } = await import("./menu-discovery.js");
    expect(countPrices("Lunes 11.00 - 03.00\nMartes 13.30h a 16.00h")).toBe(0);
    expect(countPrices("Paella 12.00 - 15.00 €\nVi 4,50 - 9,00")).toBe(4);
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

describe("menus that are pictures", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const words = "<p>La nostra carta: tapes, pizza, pasta, postres, begudes, vins, ramen, sushi, tofu i curry</p>";
  const prices = Array.from({ length: 12 }, (_, index) => `<p>Plat ${index} ${index + 5},50 €</p>`).join("");
  function site(pages: Record<string, string>, imageBytes = 50_000) {
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const { pathname } = new URL(String(input));
      if (pathname.endsWith(".png")) return new Response(new Uint8Array(imageBytes), { headers: { "Content-Type": "image/png" } });
      const body = pages[pathname];
      return new Response(body ?? "not found", { status: body ? 200 : 404, headers: { "Content-Type": "text/html" } });
    }));
  }
  const discover = (address: string) => new WebsiteMenuDiscoverer().discover(address);

  it("takes the picture of the menu together with the text of the page", async () => {
    site({ "/carta": `${words}<img src="/uploads/Cafeteria-menu.png"><img src="/uploads/terrassa.png">` });
    const { images, upload } = await discover("https://example.com/carta");
    expect(images?.map(({ filename, mimetype }) => [filename, mimetype])).toEqual([["Cafeteria-menu.png", "image/png"]]);
    expect(upload.mimetype).toBe("text/plain");
  });

  it("finds it from the front page, but prefers a page with prices", async () => {
    const home = '<a href="/carta">Carta</a><a href="/menus">Menus</a>';
    const picture = `${words}<img src="/carta-estiu.png">`;
    site({ "/": home, "/carta": picture });
    expect(await discover("https://example.com/")).toMatchObject({ sourceUrl: "https://example.com/carta", images: [{ filename: "carta-estiu.png" }] });
    site({ "/": home, "/carta": picture, "/menus": prices });
    const priced = await discover("https://example.com/");
    expect(priced.sourceUrl).toBe("https://example.com/menus");
    expect(priced.images).toBeUndefined();
  });

  it("takes the numbered pages of a menu, in order, and only on a menu page", async () => {
    const pages = '<a href="/u/2.-PLATOS.png"><img src="/u/2.-PLATOS.png"></a><a href="/u/1.-Starter.png">1</a><img src="/u/3-postres.png"><img src="/u/terrassa.png">';
    site({ "/": '<a href="/menu/">Menú</a>', "/menu/": `<p>Menú</p>${pages}` });
    const { sourceUrl, images } = await discover("https://example.com/");
    expect(sourceUrl).toBe("https://example.com/menu/");
    expect(images?.map(({ filename }) => filename)).toEqual(["1.-Starter.png", "2.-PLATOS.png", "3-postres.png"]);
    const found = (address: string, html: string) => menuImageUrls({ url: new URL(address), buffer: Buffer.from(html) });
    expect(found("https://example.com/galeria", pages)).toEqual([]);
    expect(found("https://example.com/menu", '<img src="/1-sala.png"><img src="/7-cuina.png"><img src="/2024-bar.png">')).toEqual([]);
  });

  it("leaves out pictures too small to read", async () => {
    site({ "/carta": `${words}<img src="/menu.png">` }, 2_000);
    expect((await discover("https://example.com/carta")).images).toBeUndefined();
  });

  it("knows a menu by its file name, once, and not the icons or the photos", () => {
    const html = `
      <img src="/a/mgb_menu_desktop_v1.png"><img src="/a/mgb_menu_mobile_v1.png">
      <img src="/a/carta-300x200.jpg" srcset="/a/carta-300x200.jpg 300w, /a/carta.jpg 1400w">
      <img src="/a/menu-icon.png"><img src="/a/MENU_0070-372x446.jpg"><img src="/a/documenta.jpg">
      <a href="/a/CARTA+CF+ESP.jpg">Carta</a>`;
    const found = menuImageUrls({ url: new URL("https://example.com/"), buffer: Buffer.from(html) });
    expect(found.map((url) => url.pathname)).toEqual(["/a/mgb_menu_desktop_v1.png", "/a/carta.jpg", "/a/CARTA+CF+ESP.jpg"]);
  });
});

describe("a website that cannot be read", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["was busy", 503, 2],
    ["refuses", 403, 1],
  ])("tries once more when it %s, or not", async (_, status, times) => {
    const fetchMock = vi.fn(async () => new Response("no", { status }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(new WebsiteMenuDiscoverer().discover("https://example.com/carta")).rejects.toThrow(MenuDiscoveryError);
    expect(fetchMock).toHaveBeenCalledTimes(times);
  });

  it("reads it if it answers the second time", async () => {
    const menu = Array.from({ length: 12 }, (_, index) => `<p>Plat ${index} ${index + 5},50 €</p>`).join("");
    vi.stubGlobal("fetch", vi.fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockImplementation(async () => new Response(menu, { headers: { "Content-Type": "text/html" } })));
    expect((await new WebsiteMenuDiscoverer().discover("https://example.com/carta")).sourceUrl).toBe("https://example.com/carta");
  });

  it.each([
    [new Response("no", { status: 404 }), /no longer exists/],
    [new Response("no", { status: 403 }), /does not let us read it/],
    [new Response("no", { status: 500 }), /could not be opened/],
    [new Response("<p>One moment, please... Please wait while your request is being verified...</p>", { headers: { "Content-Type": "text/html" } }), /does not let us read it/],
    [new TypeError("fetch failed"), /could not be opened/],
  ])("says why in words, and what to do (%#)", async (answer, words) => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    }));
    const error = await new WebsiteMenuDiscoverer().discover("https://example.com/carta").catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(MenuDiscoveryError);
    expect((error as Error).message).toMatch(words);
    expect((error as Error).message).toMatch(/upload photos/i);
  });
});

describe("the opening hours of a website", () => {
  const jsonLd = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  const spec = (dayOfWeek: string | string[], opens: string, closes: string) => ({ dayOfWeek, opens, closes });

  it("reads the structured data, with lunch and dinner apart", () => {
    const html = jsonLd({
      openingHoursSpecification: [
        spec(["https://schema.org/Tuesday", "Wednesday"], "13:00:00", "16:00:00"),
        spec(["Tuesday", "Wednesday"], "20:00", "23:30"),
        spec("Saturday", "20:00", "02:00"),
        spec("Monday", "00:00", "00:00"),
      ],
    });
    expect(extractOpeningHoursFromHtml(html)).toBe("Mo off; Tu-We 13:00-16:00, 20:00-23:30; Sa 20:00-02:00");
    expect(extractOpeningHoursFromHtml(jsonLd({ openingHours: ["Mo-Fr 13:00-16:00", "Sa 13:00-17:00"] }))).toBe(
      "Mo-Fr 13:00-16:00; Sa 13:00-17:00",
    );
  });

  it("reads every marked tag", () => {
    const html = '<span itemprop="openingHours">Mo-Fr 13:00-16:00</span><span itemprop="openingHours">Sa 13:00-17:00</span>';
    expect(extractOpeningHoursFromHtml(html)).toBe("Mo-Fr 13:00-16:00; Sa 13:00-17:00");
  });

  it("keeps the hours of a text only when they are of the whole week", () => {
    expect(extractOpeningHoursFromHtml("<p>Horari: Dl-Dv 13:00-16:00, Ds-Dg 13:00-17:00</p>")).toBe("Mo-Fr 13:00-16:00; Sa-Su 13:00-17:00");
    // The weekend is on the next line.
    expect(extractOpeningHoursFromHtml("<p>Horari: Dl-Dv 13:00-16:00<br>Ds 13:00-17:00</p>")).toBeUndefined();
    expect(extractOpeningHoursFromHtml("<p>Horari: 13:00-16:00<br>Dilluns tancat</p>")).toBeUndefined();
  });

  it("leaves out what it does not understand", () => {
    expect(extractOpeningHoursFromHtml(jsonLd({ openingHours: "Obert els migdies" }))).toBeUndefined();
  });
});
