import { expect } from "@playwright/test";
import { BRASERIA, CANTINA_MIXTA, GREEN_BOWL, MENUS, SEARCH_RESULTS } from "./fixtures/discover.ts";
import { scenario } from "./support/scenario.ts";

/**
 * Descobrir i decidir: una persona vegana vol decidir on anar a dinar. Cerca un local, filtra,
 * obre la carta i comprova què pot demanar. Travessa cerca, mapa, filtres, fitxa i carta.
 *
 * Amb `--live` la cerca i les cartes són les reals: la query és la de `EXPLORE_QUERY`.
 */
const QUERY = process.env.EXPLORE_QUERY ?? "Green Bowl";

scenario(
  {
    id: "discover-and-decide",
    title: "Descobrir i decidir: de la cerca a la carta",
    goal: "Una persona vegana troba un local, entén com de vegà és i sap què hi pot demanar, amb la font a la vista.",
    persona: "Vegana ètica, mòbil o portàtil, sap on és però no coneix el local.",
    areas: ["search", "map", "menus"],
    preconditions: ["`npm run build` fet", "Dades de prova (3 locals i 2 cartes) o, amb --live, una query real a EXPLORE_QUERY"],
    criteria: {
      C1: { kind: "auto", text: "El mapa es mostra en menys de 5 s." },
      C2: { kind: "auto", text: "La cerca dona almenys un resultat en menys de 5 s." },
      C3: { kind: "human", text: "Es veu de seguida quins locals són 100 % vegans i quins només tenen opcions («Veg-friendly»)." },
      C4: { kind: "auto", text: "El filtre «Vegà» treu els locals que no són 100 % vegans." },
      C5: { kind: "auto", text: "La carta s'obre i mostra plats." },
      C6: { kind: "auto", text: "La carta indica d'on ve la informació (font o data)." },
      C7: { kind: "human", text: "Cap plat dubtós es mostra com a «Vegà»: el que no se sap diu «Desconegut» o «Vegetarià»." },
      C8: { kind: "human", text: "En tornar al mapa des de la carta, la cerca i els filtres continuen al mapa." },
      C9: { kind: "auto", text: "El botó Enrere del navegador porta de la carta al mapa." },
    },
  },
  async (s) => {
    const { page } = s;
    await s.mock(/\/v1\/restaurants\/search\?/, SEARCH_RESULTS);
    for (const [id, menu] of Object.entries(MENUS)) await s.mock(new RegExp(`/v1/restaurants/${id}/menu$`), menu);

    await s.step("Obro el mapa", { shows: "El mapa de Barcelona, el cercador a dalt i els filtres.", criteria: ["C1"] }, async () => {
      const began = Date.now();
      await page.goto("/map");
      await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 15_000 });
      await s.check("C1", async () => {
        const ms = Date.now() - began;
        expect(ms, `el mapa ha trigat ${ms} ms`).toBeLessThan(5000);
        return `${ms} ms`;
      });
    });

    await s.step(`Cerco «${QUERY}»`, { shows: "Una llista de resultats i pins al mapa.", criteria: ["C2"] }, async () => {
      const search = page.getByRole("searchbox").or(page.getByPlaceholder(/Cerca un restaurant|Search for a restaurant/i)).first();
      const began = Date.now();
      await search.fill(QUERY);
      await search.press("Enter");
      await s.check("C2", async () => {
        await expect(page.locator(".restaurant-results li").first()).toBeVisible({ timeout: 5000 });
        return `${Date.now() - began} ms · ${await page.locator(".restaurant-results li").count()} resultats`;
      });
    });

    await s.step("Miro els resultats", { shows: "Cada local indica si és 100 % vegà o Veg-friendly.", criteria: ["C3"] }, async () => {
      await page.locator(".restaurant-results").scrollIntoViewIfNeeded().catch(() => undefined);
    });
    await s.judge(["C3"]);

    await s.step("Filtro per «Vegà»", { shows: "Només queden els locals 100 % vegans.", criteria: ["C4"] }, async () => {
      const before = await page.locator(".restaurant-results li").count();
      await page.locator(".filter-pill.pill-vegan").first().click();
      await s.check("C4", async () => {
        const after = await page.locator(".restaurant-results li").count();
        if (!s.live) {
          await expect(page.locator(".restaurant-results li", { hasText: BRASERIA.name })).toHaveCount(0);
          await expect(page.locator(".restaurant-results li", { hasText: CANTINA_MIXTA.name })).toHaveCount(0);
          await expect(page.locator(".restaurant-results li", { hasText: GREEN_BOWL.name })).toHaveCount(1);
        }
        expect(after, "el filtre no ha de mostrar més locals").toBeLessThanOrEqual(before);
        return `${before} → ${after} resultats`;
      });
    });

    await s.step("Obro la carta d'un local", { shows: "La carta amb els plats i el veredicte de cada un.", criteria: ["C5", "C6"] }, async () => {
      // With fixtures the result order depends on distance, so pick the local whose menu we know.
      const result = s.live ? page.locator(".restaurant-results li").first() : page.locator(".restaurant-results li", { hasText: GREEN_BOWL.name });
      await result.getByRole("button", { name: /^(Carta|Menu)$/ }).click();
      await s.check("C5", async () => {
        if (!s.live) await expect(page.getByText("Bol de quinoa i cigrons")).toBeVisible({ timeout: 15_000 });
        else await expect.poll(async () => s.veganDishes().length + (await page.locator("li, article").count()), { timeout: 30_000 }).toBeGreaterThan(0);
      });
      await s.check("C6", async () => {
        const text = (await page.locator("body").innerText()).toLowerCase();
        expect(/font|source|actualitzat|updated|web del restaurant|restaurant website/.test(text), "no es veu cap referència a la font").toBe(true);
      });
    });

    await s.step("Reviso els plats que surten com a vegans", { shows: "Els plats, un per un, amb la seva etiqueta.", criteria: ["C7"] }, async () => {
      await page.mouse.wheel(0, 300);
    });
    await s.judge(["C7"], s.veganDishes().length ? `El sistema ha mostrat com a vegans: ${s.veganDishes().join(" · ")}` : "No s'ha capturat cap plat vegà de l'API; mira'ls a la pantalla.");

    await s.step("Torno al mapa", { shows: "El mapa amb la mateixa cerca i el filtre activat.", criteria: ["C8", "C9"] }, async () => {
      const menuUrl = page.url();
      await page.goBack();
      await s.check("C9", async () => {
        await expect(page.locator(".leaflet-container"), `després d'Enrere seguim a ${page.url()} (la carta era a ${menuUrl})`).toBeVisible({ timeout: 5000 });
      });
      // Whatever the browser did, a person would now use the page's own button.
      if (!(await page.locator(".leaflet-container").isVisible())) await page.getByRole("button", { name: /Torna al mapa|Back to map/i }).or(page.getByText(/Torna al mapa|Back to map/i)).first().click();
      await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 15_000 });
    });
    await s.judge(["C8"]);

    await s.explore(3);
  },
);
