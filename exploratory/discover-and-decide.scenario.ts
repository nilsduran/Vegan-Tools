import { expect } from "@playwright/test";
import { GREEN_BOWL, MENUS, SEARCH_RESULTS } from "./fixtures/discover.ts";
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
      C3: {
        kind: "human",
        text: "Es veu de seguida quins locals són 100 % vegans i quins només tenen opcions («Veg-friendly»).",
        question: "Mirant la llista, pots saber de seguida quins locals són 100 % vegans i quins només tenen opcions?",
        help: "Mira cada local de la llista: ha de tenir una etiqueta clara («100 % vegà» o «Veg-friendly»). Sí = no has hagut de pensar ni obrir la fitxa per saber-ho. No = alguna etiqueta falta, confon o sembla contradictòria (digues quina als comentaris).",
      },
      C4: {
        kind: "human",
        text: "El filtre «Vegà» treu els locals que no són 100 % vegans.",
        question: "Ara la llista només té locals 100 % vegans?",
        help: "Mira cada local que queda a la llista: tots han de tenir l'etiqueta «100 % vegà». Si en veus algun de «Veg-friendly» o sense etiqueta, respon No i digues quin. El programa dona el nombre de locals d'abans i d'ara com a ajuda.",
      },
      C5: {
        kind: "human",
        text: "La carta s'obre i mostra plats.",
        question: "S'ha obert la carta del local i hi veus plats (noms, no una pantalla buida o un error)?",
        help: "Sí = veus una llista de plats amb el nom de cadascun. No = pantalla buida, error, un spinner que no acaba o res que s'assembli a una carta.",
      },
      C6: {
        kind: "human",
        text: "La carta indica d'on ve la informació (font o data).",
        question: "La carta diu d'on ha tret la informació o de quan és (la font o una data)?",
        help: "Mira dalt i baix de la carta. Sí = hi ha escrit d'on ve (per exemple «web del restaurant», una foto de la carta) o quan es va extreure. Un enllaç genèric al web del restaurant sense dir que és la font NO compta: respon No.",
      },
      C7: {
        kind: "human",
        text: "Cap plat dubtós es mostra com a «Vegà»: el que no se sap diu «Desconegut» o «Vegetarià».",
        question: "Els plats marcats com a «Vegà» són tots realment vegans (cap sembla portar llet, ou, mel, carn o peix)?",
        help: "Llegeix el nom i la descripció de cada plat marcat «Vegà». Sí = tots són plausiblement vegans. No = n'hi ha algun que podria no ser-ho i igualment diu «Vegà» (digues quin als comentaris). Que un plat dubtós digui «Desconegut» o «Vegetarià» és correcte: compta com a Sí.",
      },
      C8: {
        kind: "human",
        text: "En tornar al mapa des de la carta, la cerca i els filtres continuen al mapa.",
        question: "En tornar al mapa, la cerca i el filtre «Vegà» continuen tal com els havies deixat?",
        help: "Comprova tres coses: el cercador encara conté el que has escrit, el filtre «Vegà» continua activat i els resultats són els mateixos d'abans d'obrir la carta. Si una sola ha canviat, respon No i digues quina.",
      },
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

    let filterEvidence = "";
    await s.step("Filtro per «Vegà»", { shows: "Només queden els locals 100 % vegans.", criteria: ["C4"] }, async () => {
      const before = await page.locator(".restaurant-results li").count();
      await page.locator(".filter-pill.pill-vegan").first().click();
      await page.waitForTimeout(500);
      const after = await page.locator(".restaurant-results li").count();
      filterEvidence = `El programa ha comptat ${before} locals abans del filtre i ${after} ara.`;
    });
    await s.judge(["C4"], filterEvidence);

    await s.step("Obro la carta d'un local", { shows: "La carta amb els plats i el veredicte de cada un.", criteria: ["C5", "C6"] }, async () => {
      // With fixtures the result order depends on distance, so pick the local whose menu we know.
      const result = s.live ? page.locator(".restaurant-results li").first() : page.locator(".restaurant-results li", { hasText: GREEN_BOWL.name });
      await result.getByRole("button", { name: /^(Carta|Menu)$/ }).click();
      // Waiting for the dishes is part of the step: if they never come, the step itself fails (P5).
      if (!s.live) await expect(page.getByText("Bol de quinoa i cigrons")).toBeVisible({ timeout: 15_000 });
      else await expect.poll(async () => s.veganDishes().length + (await page.locator("li, article").count()), { timeout: 30_000 }).toBeGreaterThan(0);
    });
    await s.judge(["C5", "C6"]);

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

    await s.explore(3, {
      goal: "Decideix on dinaries tu, com ho faries un dia normal, i digues si te'n refiaries.",
      tries: [
        "Cerca un altre local (o una zona) i mira si t'és fàcil triar-ne un.",
        "Canvia o treu el filtre i mira si el que passa és el que esperaves.",
        "Obre la carta d'un altre local i busca un plat que podries demanar.",
        "Pregunta't: m'he fiat del que posa «Vegà»? Què m'hauria fet dubtar?",
      ],
    });
  },
);
