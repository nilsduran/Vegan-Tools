import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";
import { bundledPlacesIndex, PlacesIndex } from "./places-index.js";
import { coreName } from "./search-text.js";
import { MemoryRepository } from "./store.js";

const line = (id: string, name: string, lat: number, lon: number, street = "", town = "Barcelona", website = "") =>
  [id, name, lat, lon, street, town, website].join("\t");

const index = new PlacesIndex(() =>
  [
    line("1", "Restaurante La Peça", 41.3911, 2.1361, "Av. Diagonal, 600", "Barcelona", "http://www.lapeca.example/"),
    line("2", "L’Ànec", 41.3874, 2.17),
    line("3", "La Peça", 41.98, 2.82, "", "Girona"),
    line("4", "Pizzeria Napoli", 41.4, 2.16, "Carrer de Verdi, 1", "Barcelona", "https://www.facebook.com/napoli"),
  ].join("\n"),
);
const BCN = { latitude: 41.387, longitude: 2.17 };
const names = (query: string, near = BCN) => index.search(query, near).map((place) => place.name);

describe("coreName", () => {
  it("drops the kind of place around a name, and nothing else", () => {
    expect(coreName("Restaurant Bar La Peça")).toBe("La Peça");
    expect(coreName("Napoli restaurante")).toBe("Napoli");
    expect(coreName("Cafè")).toBe("Cafè");
    expect(coreName("Bar del Pla")).toBe("del Pla");
  });
});

describe("PlacesIndex", () => {
  it("finds a name however its accents, apostrophes and kind of place are written", () => {
    expect(names("Restaurant La Peca")[0]).toBe("Restaurante La Peça");
    expect(names("lanec")).toEqual(["L’Ànec"]);
    expect(names("Bar L'Anec")).toEqual(["L’Ànec"]);
    expect(names("lapeça")).toContain("La Peça");
  });

  it("orders equally good names by distance and narrows them with the street or the town", () => {
    expect(names("la peça")[0]).toBe("La Peça"); // the exact name first
    expect(names("peça")).toEqual(["Restaurante La Peça", "La Peça"]);
    expect(names("peça girona")).toEqual(["La Peça"]);
    expect(names("peça diagonal")).toEqual(["Restaurante La Peça"]);
    expect(names("diagonal")).toEqual([]);
  });

  it("answers nothing for places far away, and never says that one is vegan", () => {
    expect(index.search("la peça", { latitude: 51.5, longitude: -0.12 })).toEqual([]);
    const [found] = index.search("peça", BCN);
    expect(found).toMatchObject({ id: "overture-1", provider: "overture", websiteUrl: "http://www.lapeca.example/" });
    expect(found?.isVegan).toBeUndefined();
    expect(index.search("napoli", BCN)[0]?.websiteUrl).toBeUndefined();
    expect(index.get("overture-1")?.name).toBe("Restaurante La Peça");
  });

  it("leaves out places known to have closed", () => {
    const closed = new PlacesIndex(() => line("9", "Rasoterra", 41.38, 2.18));
    expect(closed.search("rasoterra", BCN)).toEqual([]);
    expect(closed.get("overture-9")).toBeUndefined();
  });

  it("reads the list that ships with the API", () => {
    expect(bundledPlacesIndex().search("pizzeria", BCN).length).toBeGreaterThan(5);
  });
});

describe("Restaurant search with the bundled list", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const venue = (name: string, lat: number, lon: number) => ({
    properties: { place_id: name, name, categories: ["catering.restaurant"], formatted: name },
    geometry: { coordinates: [lon, lat] },
  });

  async function search(query: string, autocomplete: object[], byName: object[] = []) {
    vi.stubEnv("GEOAPIFY_API_KEY", "test-key");
    const asked: URL[] = [];
    vi.stubGlobal("fetch", async (input: string) => {
      const url = new URL(input);
      asked.push(url);
      const features = url.pathname.includes("autocomplete") ? autocomplete : byName;
      return new Response(JSON.stringify({ features }), { headers: { "content-type": "application/json" } });
    });
    const app = await buildApp({ repo: new MemoryRepository(), placesIndex: index });
    const response = await app.inject({
      method: "GET",
      url: `/v1/restaurants/search?q=${encodeURIComponent(query)}&latitude=41.387&longitude=2.17`,
    });
    return { asked, results: response.json() as Array<{ name: string; websiteUrl?: string }>, app };
  }

  it("still asks Geoapify by name when the list has a place with that very name", async () => {
    const { asked, results } = await search("Restaurant La Peça", [venue("Restaurant El Galliner", 41.49, 2.13)]);
    expect(asked.map((url) => url.pathname).sort()).toEqual(["/v1/geocode/autocomplete", "/v2/places"]);
    expect(results[0]?.name).toContain("La Peça");
  });

  it("asks both at once for a name that the list only has as part of another", async () => {
    const { asked, results, app } = await search(
      "Restaurant Peça",
      [venue("Restaurant El Galliner", 41.49, 2.13)],
      [venue("La Peça", 41.3912, 2.1356)],
    );
    expect(asked.find((url) => url.pathname.endsWith("/places"))?.searchParams.get("name")).toBe("Peça");
    // One entry for the place both know, with the website that only the list has.
    expect(results.filter((r) => r.name.endsWith("La Peça") && r.websiteUrl)).toHaveLength(1);
    expect(results[0]?.name).toContain("La Peça");

    const byId = await app.inject({ method: "GET", url: "/v1/restaurants/overture-2" });
    expect(byId.json()).toMatchObject({ name: "L’Ànec", provider: "overture" });
  });
});
