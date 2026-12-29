import { afterEach, describe, expect, it, vi } from "vitest";
import { NOT_A_MENU_ERROR } from "@vegan-tools/domain";
import { buildApp } from "./app.js";
import { MemoryRepository } from "./store.js";
import type { MenuAnalyzer } from "./menu-analyzer.js";
import type { IngredientExtractor } from "./ingredient-extractor.js";
import type { MenuDiscoverer } from "./menu-discovery.js";
import { isPlausibleOfficialWebsite, type RestaurantWebsiteFinder } from "./restaurant-website-finder.js";
import { MemoryRestaurantMenuCache } from "./restaurant-menu-cache.js";
import { usageCounters } from "./usage-counters.js";
import { CURATED_RESTAURANTS } from "./curated-restaurants.js";
import { KnownRestaurants } from "./known-restaurants.js";
import { rulesJudge } from "./rules-judge.test-helper.js";

describe("API", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("allows local web origins across loopback hostnames", async () => {
    vi.stubEnv("WEB_ORIGIN", "http://localhost:5173");
    const app = await buildApp(new MemoryRepository());
    for (const origin of [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://[::1]:5173",
    ]) {
      const response = await app.inject({
        method: "OPTIONS",
        url: "/health",
        headers: {
          origin,
          "access-control-request-method": "GET",
        },
      });
      expect(response.statusCode).toBe(204);
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
    }
    await app.close();
  }, 30_000);

  it("answers 503 at /health/writes when what people write is not being kept", async () => {
    const app = await buildApp(new MemoryRepository());
    const withoutDatabase = await app.inject({ method: "GET", url: "/health/writes" });
    expect(withoutDatabase.statusCode).toBe(503);
    expect(withoutDatabase.json().problem).toMatch(/no database/);

    vi.spyOn(usageCounters, "checkWrites").mockResolvedValueOnce({ ok: true });
    const working = await app.inject({ method: "GET", url: "/health/writes" });
    expect(working.statusCode).toBe(200);
    expect(working.headers["cache-control"]).toBe("no-store");
    await app.close();
  });

  it("returns a request ID on successful and error responses", async () => {
    const app = await buildApp(new MemoryRepository());
    const successful = await app.inject({
      method: "GET",
      url: "/health",
      headers: { "x-request-id": "smoke-request-123" },
    });
    expect(successful.headers["x-request-id"]).toBe("smoke-request-123");

    const error = await app.inject({ method: "GET", url: "/route-that-does-not-exist" });
    expect(error.statusCode).toBe(404);
    expect(error.headers["x-request-id"]).toBeDefined();
    expect(error.json()).toMatchObject({
      code: "NOT_FOUND",
      requestId: error.headers["x-request-id"],
    });
    await app.close();
  });

  it("adds CORS headers for the production web origin on actual API responses", async () => {
    vi.stubEnv("WEB_ORIGIN", "\"https://vegan-tools.onrender.com/\"");
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "GET",
      url: "/v1/menus/recent",
      headers: { origin: "https://vegan-tools.onrender.com" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "https://vegan-tools.onrender.com",
    );
    await app.close();
  });

  it.each([
    ["GET", "/v1/menus/recent"],
    ["POST", "/v1/restaurants/venue-1/reviews"],
    ["DELETE", "/v1/restaurants/venue-1/reviews"],
    ["DELETE", "/v1/users/user-1/visits/visit-1"],
    ["DELETE", "/v1/users/me"],
    ["PUT", "/v1/users/user-1/top4"],
    ["PATCH", "/v1/menus/analyses/menu-1"],
  ])("lets the web, and no other site, call %s %s from a browser", async (method, url) => {
    const app = await buildApp(new MemoryRepository());
    const preflight = (origin: string) =>
      app.inject({
        method: "OPTIONS",
        url,
        headers: {
          origin,
          "access-control-request-method": method,
          "access-control-request-headers": "authorization,content-type",
        },
      });

    const allowed = await preflight("https://vegantools.org");
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers["access-control-allow-origin"]).toBe("https://vegantools.org");
    expect(String(allowed.headers["access-control-allow-methods"]).split(/,\s*/)).toContain(method);
    expect(allowed.headers["access-control-allow-headers"]).toBe("authorization,content-type");

    const other = await preflight("https://example.com");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
    await app.close();
  });

  it("rejects an invalid GTIN before external lookup", async () => {
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({ method: "GET", url: "/v1/products/3017620422004" });
    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("requires authentication to correct a product", async () => {
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "POST",
      url: "/v1/products/3017620422003/correction",
      payload: { verdict: "vegan" },
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("does not take a place for 100% vegan from OpenStreetMap alone", async () => {
    const lookup = (diet: string) => vi.fn(async () => Response.json([{
      osm_id: 42, osm_type: "node", name: "La Verda", display_name: "La Verda, Barcelona", lat: "41.39", lon: "2.16",
      type: "restaurant", category: "amenity", extratags: { "diet:vegan": diet },
    }]));
    for (const diet of ["only", "yes"]) {
      vi.stubGlobal("fetch", lookup(diet));
      const app = await buildApp(new MemoryRepository());
      const response = await app.inject({ method: "GET", url: "/v1/restaurants/node-42" });
      expect(response.json().name).toBe("La Verda");
      expect(response.json().isVegan).toBeFalsy();
      expect(response.json().tags).toContain("vegan_options");
      await app.close();
    }
  });

  it("finds restaurant candidates by name and area", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([
      {
        osm_id: 42,
        osm_type: "node",
        name: "Green Kitchen",
        display_name: "Green Kitchen, Eixample, Barcelona",
        lat: "41.39",
        lon: "2.16",
        type: "restaurant",
        category: "amenity",
        extratags: { website: "https://example.com/menu" },
      },
    ]), { status: 200, headers: { "Content-Type": "application/json" } })));
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "GET",
      url: "/v1/restaurants/search?q=Green%20Kitchen&near=Barcelona",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()[0]).toMatchObject({
      name: "Green Kitchen",
      websiteUrl: "https://example.com/menu",
    });
    await app.close();
  });

  it("does not use public Nominatim for live autocomplete", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      new Response(JSON.stringify({ features: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "GET",
      url: "/v1/restaurants/search?q=Green&autocomplete=true",
    });
    expect(response.statusCode).toBe(200);
    // Ensure Nominatim was not called
    const calledNominatim = fetchMock.mock.calls.some((callArgs) =>
      String(callArgs[0] ?? "").includes("nominatim.openstreetmap.org"),
    );
    expect(calledNominatim).toBe(false);
    await app.close();
  });

  it("searches restaurants from Geoapify when configured", async () => {
    vi.stubEnv("GEOAPIFY_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      type: "FeatureCollection",
      features: [{
        properties: {
          place_id: "geo-42",
          name: "El Pa Torrat",
          formatted: "Barcelona",
          website: "https://example.com/",
        },
        geometry: {
          type: "Point",
          coordinates: [2.16, 41.39],
        },
      }],
    }), { status: 200, headers: { "Content-Type": "application/json" } })));
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "GET",
      url: "/v1/restaurants/search?q=El%20Pa%20Torrat&near=Barcelona",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()[0]).toMatchObject({
      name: "El Pa Torrat",
      provider: "geoapify",
      websiteUrl: "https://example.com/",
    });
    await app.close();
  });

  it("restricts Geoapify suggestions to dining venues near the chosen area", async () => {
    vi.stubEnv("GEOAPIFY_API_KEY", "test-key");
    const fetchMock = vi.fn(async (_input: string | URL | Request) => new Response(JSON.stringify({
      type: "FeatureCollection",
      features: [{
        properties: {
          place_id: "geo-42",
          name: "El Pa Torrat",
          formatted: "Carrer de Santaló, Barcelona",
        },
        geometry: {
          type: "Point",
          coordinates: [2.16, 41.39],
        },
      }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const app = await buildApp(new MemoryRepository());
    const sessionToken = "12345678123441238123123456789012";
    const response = await app.inject({
      method: "GET",
      url:
        `/v1/restaurants/search?q=El%20Pa&autocomplete=true&sessionToken=${sessionToken}` +
        "&near=Barcelona",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()[0]).toMatchObject({
      id: "geoapify-geo-42",
      name: "El Pa Torrat",
      provider: "geoapify",
    });
    const requestedUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(requestedUrl.pathname).toBe("/v1/geocode/autocomplete");
    expect(requestedUrl.searchParams.get("text")).toBe("El Pa");
    await app.close();
  });

  it("infers a typed city from the same restaurant query", async () => {
    vi.stubEnv("GEOAPIFY_API_KEY", "test-key");
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.hostname === "nominatim.openstreetmap.org") {
        return new Response(
          JSON.stringify([{ addresstype: "city", type: "city" }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({
        type: "FeatureCollection",
        features: [{
          properties: {
            place_id: "geo-ny",
            name: "Cafe Example",
            formatted: "New York, NY",
          },
          geometry: {
            type: "Point",
            coordinates: [-74, 40.71],
          },
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "GET",
      url: "/v1/restaurants/search?q=Cafe%20Example%20New%20York",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()[0]?.name).toBe("Cafe Example");
    const geoapifyCall = fetchMock.mock.calls.find(([input]) =>
      new URL(String(input)).hostname === "api.geoapify.com"
    );
    const requestedUrl = new URL(String(geoapifyCall?.[0]));
    expect(requestedUrl.searchParams.get("text")).toBe("Cafe Example New York");
    await app.close();
  });

  it("resolves a Geoapify place details when website is missing", async () => {
    vi.stubEnv("GEOAPIFY_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.hostname === "api.geoapify.com") {
        return new Response(JSON.stringify({
          features: [{
            properties: {
              website: "https://example.com/menu",
            },
          }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "POST",
      url: "/v1/restaurants/resolve",
      payload: {
        id: "geoapify-geo-42",
        name: "El Pa Torrat",
        address: "Barcelona",
        latitude: 41.39,
        longitude: 2.16,
        mapUrl: "https://www.openstreetmap.org/#map=17/41.39/2.16",
        provider: "geoapify",
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      websiteUrl: "https://example.com/menu",
      provider: "geoapify",
    });
    await app.close();
  });

  it("returns approximate location from the proxy's headers, without asking a third party", async () => {
    const app = await buildApp(new MemoryRepository());
    // Test with geo headers
    const responseWithHeaders = await app.inject({
      method: "GET",
      url: "/v1/location/approximate",
      headers: {
        "cf-iplatitude": "41.9390",
        "cf-iplongitude": "2.2454",
        "cf-ipcity": "Vic",
        "cf-ipcountry": "ES",
      },
    });
    expect(responseWithHeaders.statusCode).toBe(200);
    expect(responseWithHeaders.json()).toMatchObject({
      latitude: 41.939,
      longitude: 2.2454,
      city: "Vic",
      country: "ES",
    });

    // Without them it starts in Barcelona, and the visitor's IP goes nowhere.
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const responseFallback = await app.inject({
      method: "GET",
      url: "/v1/location/approximate",
      headers: { "x-forwarded-for": "203.0.113.5" },
    });
    vi.unstubAllGlobals();
    expect(responseFallback.json()).toMatchObject({ city: "Barcelona" });
    expect(fetchMock).not.toHaveBeenCalled();
    await app.close();
  });

  it("searches restaurants by coordinates without forced territorial bias", async () => {
    vi.stubEnv("GEOAPIFY_API_KEY", "test-key");
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.hostname === "api.geoapify.com") {
        return new Response(JSON.stringify({
          type: "FeatureCollection",
          features: [{
            properties: {
              place_id: "geo-london-1",
              name: "Purezza Camden",
              formatted: "43 Parkway, London NW1 7PN",
            },
            geometry: {
              type: "Point",
              coordinates: [-0.144, 51.538],
            },
          }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "GET",
      url: "/v1/restaurants/search?q=vegan&latitude=51.538&longitude=-0.144",
    });
    expect(response.statusCode).toBe(200);
    const results = response.json();
    expect(results.length).toBeGreaterThanOrEqual(1);
    // Temple of Seitan is next door, so either can come first.
    expect(results.map((r: { name: string }) => r.name)).toContain("Purezza Camden");

    const geoapifyCall = fetchMock.mock.calls.find(([input]) =>
      new URL(String(input)).hostname === "api.geoapify.com"
    );
    const requestedUrl = new URL(String(geoapifyCall?.[0]));
    // Strictly coordinates-based; uses circle filter
    expect(requestedUrl.searchParams.get("filter")).toBe("circle:-0.144,51.538,5000");
    expect(requestedUrl.searchParams.get("text")).toBeNull();
    await app.close();
  });

  it("emits ETag and returns 304 Not Modified when if-none-match header matches", async () => {
    const app = await buildApp(new MemoryRepository());
    const initialResponse = await app.inject({
      method: "GET",
      url: "/",
    });
    expect(initialResponse.statusCode).toBe(200);
    const etagHeader = initialResponse.headers.etag;
    expect(etagHeader).toBeDefined();

    const cachedResponse = await app.inject({
      method: "GET",
      url: "/",
      headers: {
        "if-none-match": etagHeader as string,
      },
    });
    expect(cachedResponse.statusCode).toBe(304);
    expect(cachedResponse.body).toBe("");
    await app.close();
  });

  it("uses verified web search when place providers omit the official website", async () => {
    const websiteFinder: RestaurantWebsiteFinder = {
      async find(restaurant) {
        expect(restaurant.name).toBe("Green Kitchen");
        return "https://greenkitchen.example/";
      },
    };
    const app = await buildApp(
      new MemoryRepository(),
      undefined,
      undefined,
      undefined,
      websiteFinder,
    );
    const response = await app.inject({
      method: "POST",
      url: "/v1/restaurants/resolve",
      payload: {
        id: "node-42",
        name: "Green Kitchen",
        address: "Eixample, Barcelona",
        latitude: 41.39,
        longitude: 2.16,
        mapUrl: "https://www.openstreetmap.org/node/42",
        provider: "openstreetmap",
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().websiteUrl).toBe("https://greenkitchen.example/");
    await app.close();
  });

  it("classifies a pasted ingredient list without authentication", async () => {
    const app = await buildApp({ repo: new MemoryRepository(), ingredientJudge: rulesJudge });
    const response = await app.inject({
      method: "POST",
      url: "/v1/ingredients/classify",
      payload: { ingredientsText: "Sugar, cocoa butter, milk powder" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().verdict).toBe("vegetarian");
    expect(response.json().findings[0].id).toBe("milk");
    await app.close();
  });

  it("says that a list could not be checked when nobody can judge it", async () => {
    const app = await buildApp({ repo: new MemoryRepository(), ingredientJudge: () => Promise.reject(new Error("Google is down")) });
    const response = await app.inject({ method: "POST", url: "/v1/ingredients/classify", payload: { ingredientsText: "Sugar, salt" } });
    expect(response.statusCode).toBe(503);
    expect(response.json().code).toBe("CHECK_UNAVAILABLE");
    await app.close();
  });

  it("veganizes a recipe with deterministic substitutions", async () => {
    const app = await buildApp(new MemoryRepository());
    const response = await app.inject({
      method: "POST",
      url: "/v1/recipes/veganize",
      payload: { recipeText: "2 eggs\n100 ml milk" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().substitutions).toHaveLength(2);
    await app.close();
  });

  it("extracts editable ingredient text from a photo", async () => {
    const extractor: IngredientExtractor = {
      async extract() {
        return { ingredientsText: "Cocoa, sugar, milk powder" };
      },
    };
    const app = await buildApp(new MemoryRepository(), undefined, extractor);
    const boundary = "ingredient-photo-boundary";
    const multipartBody = Buffer.from(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="image"; filename="label.jpg"\r\n` +
      `Content-Type: image/jpeg\r\n\r\n` +
      `fake-image\r\n` +
      `--${boundary}--\r\n`,
    );
    const response = await app.inject({
      method: "POST",
      url: "/v1/ingredients/extract",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: multipartBody,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().ingredientsText).toContain("milk powder");
    await app.close();
  });

  it("downloads and extracts an Open Food Facts ingredient image on demand", async () => {
    const repo = new MemoryRepository();
    await repo.saveProduct({
      gtin: "3017620422003",
      productName: "Breadsticks",
      ingredientsImageUrl: "https://images.openfoodfacts.org/images/products/label.jpg",
      verdict: "probably_vegan",
      assurance: "external",
      definitive: false,
      reason: "Plant-based category.",
      matchedIngredients: [],
      findings: [],
      classifierVersion: "test",
      traces: [],
      revision: 1,
      evidence: [],
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      new Uint8Array([1, 2, 3]),
      { status: 200, headers: { "Content-Type": "image/jpeg" } },
    )));
    const extractor: IngredientExtractor = {
      async extract() {
        return {
          ingredientsText: "Wheat flour, olive oil, salt",
          labelReading: { text: "Wheat flour, olive oil, salt", slaughter: [], secretion: [], unsure: [], unknown: [] },
        };
      },
    };
    const app = await buildApp(repo, undefined, extractor);
    const response = await app.inject({
      method: "POST",
      url: "/v1/products/3017620422003/ingredients/extract",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().ingredientsText).toContain("Wheat flour");
    expect(response.json().labelReading.slaughter).toEqual([]);
    await app.close();
  });

  it("creates, reviews, publishes, and reads a public menu without leaking its token", async () => {
    const analyzer: MenuAnalyzer = {
      async analyze(menu) {
        return {
          ...menu,
          status: "ready",
          restaurantName: "Test Kitchen",
          sections: [
            {
              id: "section-1",
              name: "Mains",
              items: [
                {
                  id: "item-1",
                  originalName: "Amanida",
                  name: "Salad",
                  description: "",
                  price: "9 €",
                  verdict: "unknown",
                  reason: "Ingredients are incomplete.",
                  modifications: [],
                },
              ],
            },
          ],
        };
      },
    };
    const app = await buildApp(new MemoryRepository(), analyzer);
    const boundary = "vegan-tools-test-boundary";
    const multipartBody = Buffer.from(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="restaurantName"\r\n\r\n` +
      `Chosen Kitchen\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="sourceUrl"\r\n\r\n` +
      `https://example.com/menu\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="files"; filename="menu.txt"\r\n` +
      `Content-Type: text/plain\r\n\r\n` +
      `Sample menu\r\n` +
      `--${boundary}--\r\n`,
    );
    const created = await app.inject({
      method: "POST",
      url: "/v1/menus/analyses",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: multipartBody,
    });
    expect(created.statusCode).toBe(202);
    const draft = created.json();
    await new Promise((resolve) => setImmediate(resolve));

    const reviewed = await app.inject({
      method: "GET",
      url: `/v1/menus/analyses/${draft.id}?token=${encodeURIComponent(draft.editToken)}`,
    });
    expect(reviewed.json().status).toBe("ready");
    expect(reviewed.json().sourceFiles).toHaveLength(1);
    const savedSource = await app.inject({
      method: "GET",
      url: reviewed.json().sourceFiles[0].url,
    });
    expect(savedSource.statusCode).toBe(200);
    expect(savedSource.body).toContain("Sample menu");

    const published = await app.inject({
      method: "POST",
      url: `/v1/menus/${draft.id}/publish?token=${encodeURIComponent(draft.editToken)}`,
    });
    expect(published.statusCode).toBe(200);
    const slug = published.json().publicSlug;

    const publicMenu = await app.inject({
      method: "GET",
      url: `/v1/public/menus/${slug}`,
    });
    expect(publicMenu.statusCode).toBe(200);
    expect(publicMenu.json().restaurantName).toBe("Chosen Kitchen");
    expect(publicMenu.json().sourceUrl).toBe("https://example.com/menu");
    expect(publicMenu.json()).not.toHaveProperty("editToken");
    await app.close();
  });

  it("discovers and analyzes a menu from a selected restaurant website", async () => {
    const analyzer: MenuAnalyzer = {
      async analyze(menu) {
        return {
          ...menu,
          status: "ready",
          restaurantName: "Name inferred from page",
          sections: [{
            id: "section",
            name: "Mains",
            items: [{
              id: "dish",
              originalName: "Amanida",
              name: "Salad",
              description: "",
              price: "",
              verdict: "vegan",
              reason: "Plant ingredients only.",
              modifications: [],
            }],
          }],
        };
      },
    };
    const discoverer: MenuDiscoverer = {
      async discover() {
        return {
          sourceUrl: "https://example.com/menu.pdf",
          upload: {
            filename: "menu.pdf",
            mimetype: "application/pdf",
            buffer: Buffer.from("menu"),
          },
        };
      },
    };
    const app = await buildApp(
      new MemoryRepository(),
      analyzer,
      undefined,
      discoverer,
    );
    const created = await app.inject({
      method: "POST",
      url: "/v1/menus/discover",
      payload: {
        restaurantName: "Chosen Kitchen",
        websiteUrl: "https://example.com/",
      },
    });
    expect(created.statusCode).toBe(202);
    const draft = created.json();
    await new Promise((resolve) => setImmediate(resolve));
    const reviewed = await app.inject({
      method: "GET",
      url: `/v1/menus/analyses/${draft.id}?token=${encodeURIComponent(draft.editToken)}`,
    });
    expect(reviewed.json()).toMatchObject({
      status: "ready",
      restaurantName: "Chosen Kitchen",
      sourceUrl: "https://example.com/menu.pdf",
    });
    await app.close();
  });

  it("knows that a pasted link belongs to a curated vegan venue, but not because the client says so", async () => {
    const contexts: Array<boolean | undefined> = [];
    const analyzer: MenuAnalyzer = {
      async analyze(menu, _uploads, options) {
        contexts.push(options?.isVegan);
        return { ...menu, status: "ready", sections: [] };
      },
    };
    const discoverer: MenuDiscoverer = {
      async discover(websiteUrl) {
        return { sourceUrl: websiteUrl, upload: { filename: "menu.txt", mimetype: "text/plain", buffer: Buffer.from("menu") } };
      },
    };
    const app = await buildApp(new MemoryRepository(), analyzer, undefined, discoverer);
    const steakhouse = { id: "osm-N-1", name: "Steakhouse", address: "", latitude: 41.39, longitude: 2.17, provider: "openstreetmap", mapUrl: "https://www.openstreetmap.org/", isVegan: true };
    // One whose menu is not already curated, so it has to be read from its website.
    const curated = CURATED_RESTAURANTS.find((venue) => venue.websiteUrl && isPlausibleOfficialWebsite(venue.websiteUrl))!;
    for (const payload of [
      { websiteUrl: "https://www.madmadvegan.com" },
      { websiteUrl: "https://example.com/" },
      { websiteUrl: "https://www.madmadvegan.com", restaurant: steakhouse },
      { websiteUrl: curated.websiteUrl, restaurant: curated },
      // Read again from its page: the app says whose menu it is, and only the id is believed.
      { websiteUrl: "https://www.madmadvegan.com", restaurantName: "Mad Mad Vegan" },
      { websiteUrl: "https://www.madmadvegan.com", restaurantName: "Mad Mad Vegan", restaurantId: "geoapify-madrid" },
      { websiteUrl: curated.websiteUrl, restaurantName: curated.name, restaurantId: curated.id },
    ]) {
      const created = await app.inject({ method: "POST", url: "/v1/menus/discover", payload });
      expect(created.statusCode).toBe(202);
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(contexts).toEqual([true, undefined, undefined, true, undefined, undefined, true]);
    await app.close();
  });

  it("does not read a menu as all vegan when the search finds a curated venue's website for another place", async () => {
    const contexts: Array<boolean | undefined> = [];
    const analyzer: MenuAnalyzer = {
      async analyze(menu, _uploads, options) {
        contexts.push(options?.isVegan);
        return { ...menu, status: "ready", sections: [] };
      },
    };
    const discoverer: MenuDiscoverer = {
      async discover(websiteUrl) {
        return { sourceUrl: websiteUrl, upload: { filename: "menu.txt", mimetype: "text/plain", buffer: Buffer.from("menu") } };
      },
    };
    const madrid = { id: "geoapify-madrid", name: "Mad Mad Vegan", address: "Calle Mayor, 1, Madrid", latitude: 40.41, longitude: -3.7, provider: "geoapify", mapUrl: "https://www.openstreetmap.org/" } as const;
    // The server has shown this place, without a website; then it learns the one that the search finds.
    const get = vi.spyOn(KnownRestaurants.prototype, "get").mockReturnValue(madrid);
    const finder: RestaurantWebsiteFinder = { find: async () => "https://www.madmadvegan.com/" };
    const app = await buildApp(new MemoryRepository(), analyzer, undefined, discoverer, finder);
    const { latitude, longitude, name } = CURATED_RESTAURANTS[0]!;
    // The second one says that it is where a curated venue is, but the server knows that place.
    for (const restaurant of [madrid, { ...madrid, name, latitude, longitude }]) {
      const created = await app.inject({ method: "POST", url: "/v1/menus/discover", payload: { restaurant } });
      expect(created.statusCode).toBe(202);
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(contexts).toEqual([undefined, undefined]);
    get.mockRestore();
    await app.close();
  });

  it("is not sure about the squid of a place that the map lists as vegan, but not because the client says so", async () => {
    const dish = (name: string, verdict: "vegan" | "non_vegetarian") => ({
      id: name, originalName: name, name, description: "", price: "", verdict, reason: "Contains it.", modifications: [],
    });
    const sections = [{ id: "s", name: "Mains", items: [dish("Squid", "non_vegetarian"), dish("Hummus", "vegan")] }];
    const contexts: Array<boolean | undefined> = [];
    const analyzer: MenuAnalyzer = {
      async analyze(menu, _uploads, options) {
        contexts.push(options?.isVegan);
        options?.onProgress?.({ stage: "reading", sections });
        return { ...menu, status: "ready", sections };
      },
    };
    const discoverer: MenuDiscoverer = {
      async discover(websiteUrl) {
        return { sourceUrl: websiteUrl, upload: { filename: "menu.txt", mimetype: "text/plain", buffer: Buffer.from("menu") } };
      },
    };
    const listed = { id: "osm-N-2", name: "La Verda", address: "", latitude: 41.39, longitude: 2.17, provider: "openstreetmap", mapUrl: "https://www.openstreetmap.org/", websiteUrl: "https://laverda.example/", isVegan: true } as const;
    const claimed = { ...listed, id: "osm-N-3", name: "El Bou", latitude: 41.5, listedAsVegan: true };
    const get = vi.spyOn(KnownRestaurants.prototype, "get").mockImplementation((id) => (id === listed.id ? { ...listed } : undefined));
    const cache = new MemoryRestaurantMenuCache();
    const app = await buildApp({ repo: new MemoryRepository(), menuAnalyzer: analyzer, menuDiscoverer: discoverer, restaurantMenuCache: cache });
    const headers = { authorization: `Bearer x.${Buffer.from(JSON.stringify({ sub: "user-1" })).toString("base64url")}.x` };
    const verdicts = (menu: { sections: typeof sections }) => menu.sections[0]!.items.map((item) => item.verdict);

    for (const [restaurant, squid] of [[listed, "unknown"], [claimed, "non_vegetarian"]] as const) {
      const discover = () => app.inject({ method: "POST", url: "/v1/menus/discover", headers, payload: { restaurant } });
      const draft = (await discover()).json();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const read = await app.inject({ method: "GET", url: `/v1/menus/analyses/${draft.id}?token=${encodeURIComponent(draft.editToken)}` });
      expect(verdicts(read.json())).toEqual([squid, "vegan"]);
      // What is saved is what was read; the doubt is added each time it is shown.
      const saved = await cache.get(restaurant);
      expect(verdicts(saved!.menu as never)).toEqual(["non_vegetarian", "vegan"]);
      const again = await discover();
      expect(again.statusCode).toBe(200);
      expect(verdicts(again.json())).toEqual([squid, "vegan"]);
      // Also after a restart, when the server no longer remembers the place.
      const page = await app.inject({ method: "GET", url: `/v1/restaurants/${restaurant.id}/menu` });
      expect(verdicts(page.json())).toEqual([squid, "vegan"]);
    }
    // The analysis itself never takes the place for vegan.
    expect(contexts).toEqual([undefined, undefined]);
    get.mockRestore();
    await app.close();
  });

  it("does not show the raw error of the service that reads menus", async () => {
    const analyzer: MenuAnalyzer = {
      async analyze() {
        throw new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}');
      },
    };
    const discoverer: MenuDiscoverer = {
      async discover(websiteUrl) {
        return { sourceUrl: websiteUrl, upload: { filename: "menu.txt", mimetype: "text/plain", buffer: Buffer.from("menu") } };
      },
    };
    const app = await buildApp(new MemoryRepository(), analyzer, undefined, discoverer);
    const draft = (await app.inject({ method: "POST", url: "/v1/menus/discover", payload: { websiteUrl: "https://example.com/carta" } })).json();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const failed = await app.inject({ method: "GET", url: `/v1/menus/analyses/${draft.id}?token=${encodeURIComponent(draft.editToken)}` });
    expect(failed.json()).toMatchObject({ status: "failed", error: "The menu service is busy right now. Please try again in a moment." });
    await app.close();
  });

  it("says when a scanned link is not a menu, and accepts delivery pages but not social profiles", async () => {
    const analyzer: MenuAnalyzer = {
      async analyze() {
        throw new Error(NOT_A_MENU_ERROR);
      },
    };
    const discoverer: MenuDiscoverer = {
      async discover(websiteUrl) {
        return {
          sourceUrl: websiteUrl,
          upload: { filename: "page.txt", mimetype: "text/plain", buffer: Buffer.from("An article about menus") },
        };
      },
    };
    const app = await buildApp(new MemoryRepository(), analyzer, undefined, discoverer);
    const social = await app.inject({
      method: "POST",
      url: "/v1/menus/discover",
      payload: { websiteUrl: "https://www.instagram.com/some.restaurant/" },
    });
    expect(social.statusCode).toBe(422);
    const delivery = await app.inject({
      method: "POST",
      url: "/v1/menus/discover",
      payload: { websiteUrl: "https://glovoapp.com/es/bcn/stores/some-restaurant" },
    });
    expect(delivery.statusCode).toBe(202);
    const draft = delivery.json();
    await new Promise((resolve) => setImmediate(resolve));
    const read = await app.inject({
      method: "GET",
      url: `/v1/menus/analyses/${draft.id}?token=${encodeURIComponent(draft.editToken)}`,
    });
    expect(read.json()).toMatchObject({ status: "failed", error: NOT_A_MENU_ERROR });
    await app.close();
  });

  it("retries a broken listed website and shares the completed menu", async () => {
    const attemptedWebsites: string[] = [];
    const analyzer: MenuAnalyzer = {
      async analyze(menu) {
        return {
          ...menu,
          status: "ready",
          restaurantName: "Il Mulino",
          sections: [{
            id: "section",
            name: "Pizzas",
            items: [{
              id: "dish",
              originalName: "Margherita",
              name: "Margherita",
              description: "",
              price: "",
              verdict: "vegetarian",
              reason: "Contains cheese.",
              modifications: [],
            }],
          }],
        };
      },
    };
    const discoverer: MenuDiscoverer = {
      async discover(websiteUrl) {
        attemptedWebsites.push(websiteUrl);
        if (websiteUrl.includes("ilmulinopizzabakery.com")) {
          throw new Error("That website address could not be reached.");
        }
        return {
          sourceUrl: "https://www.ilmulinobcn.com/ca/carta",
          upload: {
            filename: "carta.txt",
            mimetype: "text/plain",
            buffer: Buffer.from("menu"),
          },
        };
      },
    };
    const websiteFinder: RestaurantWebsiteFinder = {
      async find(_restaurant, excludedWebsiteUrl) {
        expect(excludedWebsiteUrl).toContain("ilmulinopizzabakery.com");
        return "https://www.ilmulinobcn.com/";
      },
    };
    const sharedCache = new MemoryRestaurantMenuCache();
    const app = await buildApp(
      new MemoryRepository(),
      analyzer,
      undefined,
      discoverer,
      websiteFinder,
      sharedCache,
    );
    const restaurant = {
      id: "geoapify-il-mulino",
      name: "Il Mulino",
      address: "Barcelona",
      latitude: 41.39,
      longitude: 2.16,
      websiteUrl: "https://www.ilmulinopizzabakery.com/",
      mapUrl: "https://www.openstreetmap.org/#map=17/41.39/2.16",
      provider: "geoapify",
    };
    const created = await app.inject({
      method: "POST",
      url: "/v1/menus/discover",
      // Signed in (tests accept unverified tokens): the menu is shared.
      headers: { authorization: `Bearer x.${Buffer.from(JSON.stringify({ sub: "user-1" })).toString("base64url")}.x` },
      payload: {
        restaurantName: restaurant.name,
        websiteUrl: restaurant.websiteUrl,
        restaurant,
      },
    });
    expect(created.statusCode).toBe(202);
    await new Promise((resolve) => setImmediate(resolve));
    expect(attemptedWebsites).toEqual([
      "https://www.ilmulinopizzabakery.com/",
      "https://www.ilmulinobcn.com/",
    ]);

    const recent = await app.inject({ method: "GET", url: "/v1/menus/recent" });
    expect(recent.statusCode).toBe(200);
    expect(recent.json()[0]).toMatchObject({
      restaurant: { name: "Il Mulino" },
      menu: {
        restaurantName: "Il Mulino",
        sourceUrl: "https://www.ilmulinobcn.com/ca/carta",
        editToken: "cached",
      },
    });

    // Without some of its sections, only the person who asked for it sees it.
    const incompleteCache = new MemoryRestaurantMenuCache();
    const incompleteApp = await buildApp(
      new MemoryRepository(),
      analyzer,
      undefined,
      { discover: async () => ({ sourceUrl: "https://www.ilmulinobcn.com/ca/carta", incomplete: true, upload: { filename: "carta.txt", mimetype: "text/plain", buffer: Buffer.from("menu") } }) },
      websiteFinder,
      incompleteCache,
    );
    const incomplete = await incompleteApp.inject({
      method: "POST",
      url: "/v1/menus/discover",
      headers: { authorization: `Bearer x.${Buffer.from(JSON.stringify({ sub: "user-1" })).toString("base64url")}.x` },
      payload: { restaurantName: restaurant.name, websiteUrl: restaurant.websiteUrl, restaurant },
    });
    await new Promise((resolve) => setImmediate(resolve));
    const { id, editToken } = incomplete.json();
    const read = await incompleteApp.inject({ url: `/v1/menus/analyses/${id}?token=${encodeURIComponent(editToken)}` });
    expect(read.json().status).toBe("ready");
    expect((await incompleteApp.inject({ url: "/v1/menus/recent" })).json()).toEqual([]);
    await app.close();
  });

  it("answers with a menu already read before searching for the restaurant's website", async () => {
    const restaurant = {
      id: "geoapify-no-website",
      name: "No Website",
      address: "Barcelona",
      latitude: 41.39,
      longitude: 2.16,
      mapUrl: "https://www.openstreetmap.org/#map=17/41.39/2.16",
      provider: "geoapify" as const,
    };
    const repo = new MemoryRepository();
    const cache = new MemoryRestaurantMenuCache();
    await cache.save(restaurant, {
      ...(await repo.createMenu()),
      status: "ready",
      restaurantName: "No Website",
      sections: [{ id: "s", name: "Mains", items: [] }],
    });
    const app = await buildApp({
      repo,
      restaurantMenuCache: cache,
      restaurantWebsiteFinder: { find: () => Promise.reject(new Error("must not search")) },
    });
    const response = await app.inject({ method: "POST", url: "/v1/menus/discover", payload: { restaurant } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: "ready", restaurantName: "No Website" });
    expect(response.json().editToken).not.toBe("cached");
    await app.close();
  });

  it("holds a poll until the menu being read is finished, and keeps its original file", async () => {
    let finish = () => {};
    const reading = new Promise<void>((resolve) => (finish = resolve));
    const analyzer: MenuAnalyzer = {
      async analyze(menu) {
        await reading;
        return { ...menu, status: "ready", sections: [{ id: "s", name: "Mains", items: [] }] };
      },
    };
    const sourceFiles = [{ name: "menu.txt", mimeType: "text/plain", url: "/v1/menu-sources/x/menu.txt" }];
    const app = await buildApp({
      repo: new MemoryRepository(),
      menuAnalyzer: analyzer,
      menuSourceStore: { save: async () => sourceFiles, read: async () => undefined },
    });
    const body = '--x\r\nContent-Disposition: form-data; name="files"; filename="menu.jpg"\r\nContent-Type: image/jpeg\r\n\r\nmenu\r\n--x--\r\n';
    const created = await app.inject({
      method: "POST",
      url: "/v1/menus/analyses",
      headers: { "content-type": "multipart/form-data; boundary=x" },
      payload: body,
    });
    const draft = created.json();
    expect(draft.status).toBe("processing");
    const poll = app.inject({ method: "GET", url: `/v1/menus/analyses/${draft.id}?token=${encodeURIComponent(draft.editToken)}` });
    setTimeout(finish, 100);
    expect((await poll).json()).toMatchObject({ status: "ready", sourceFiles });
    await app.close();
  });

  it("submits dish feedback, polishes text and updates the menu", async () => {
    const memoryRepo = new MemoryRepository();
    const draft = await memoryRepo.createMenu();
    const dishId = "dish-123";
    const initialMenu = {
      ...draft,
      status: "ready" as const,
      restaurantName: "Test Restaurant",
      sections: [
        {
          id: "sec-1",
          name: "Main Courses",
          items: [
            {
              id: dishId,
              originalName: "Pasta Fresca al Pesto",
              name: "Fresh Pasta with Pesto",
              description: "Handmade pasta with basil pesto",
              price: "12,50 €",
              verdict: "vegan" as const,
              reason: "Plant-based ingredients",
              modifications: [],
            },
          ],
        },
      ],
    };
    await memoryRepo.setMenu(initialMenu);

    const mockPolisher = {
      polishDishFeedback: vi.fn().mockResolvedValue({
        reason: "Contains egg (fresh pasta is prepared with eggs)",
        reasonCa: "Conté ou (la pasta fresca s'elabora amb ou)",
        modificationNote: "Ask for dried durum wheat pasta instead",
        modificationNoteCa: "Demanar pasta seca de blat dur",
        modifications: [
          {
            target: "vegan" as const,
            note: "Ask for dried durum wheat pasta instead",
            noteCa: "Demanar pasta seca de blat dur",
          },
        ],
      }),
      polishRestaurantNotes: vi.fn().mockResolvedValue({
        communityNotes: "Shared fryer used for all fried items",
        communityNotesCa: "Fregidora compartida per a tots els fregits",
      }),
    };

    const app = await buildApp(
      memoryRepo,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      mockPolisher,
    );

    const feedbackRes = await app.inject({
      method: "POST",
      url: `/v1/menus/${draft.id}/dishes/${dishId}/feedback?token=${draft.editToken}`,
      payload: {
        verdict: "non_vegetarian",
        rawNote: "pasta port ous",
        targetModification: "vegan",
      },
    });

    expect(feedbackRes.statusCode).toBe(200);
    const feedbackPayload = feedbackRes.json();
    expect(feedbackPayload.updatedDish).toMatchObject({
      id: dishId,
      verdict: "non_vegetarian",
      reason: "Contains egg (fresh pasta is prepared with eggs)",
      reasonCa: "Conté ou (la pasta fresca s'elabora amb ou)",
      modifiableTo: "vegan",
      modifications: [
        {
          target: "vegan",
          note: "Ask for dried durum wheat pasta instead",
          noteCa: "Demanar pasta seca de blat dur",
        },
      ],
    });

    // Test restaurant notes endpoint
    const notesRes = await app.inject({
      method: "POST",
      url: `/v1/menus/${draft.id}/notes?token=${draft.editToken}`,
      payload: {
        rawNotes: "fregidora compartida",
      },
    });

    expect(notesRes.statusCode).toBe(200);
    const notesPayload = notesRes.json();
    expect(notesPayload).toMatchObject({
      communityNotes: "Shared fryer used for all fried items",
      communityNotesCa: "Fregidora compartida per a tots els fregits",
    });

    await app.close();
  });

  it("handles restaurant reviews lifecycle: public get, authenticated post, and deletion", async () => {
    const app = await buildApp(new MemoryRepository());
    const restaurantId = "rest-testing-123";

    // 1. Initial GET reviews should return empty list and zero stats
    const initialGet = await app.inject({
      method: "GET",
      url: `/v1/restaurants/${restaurantId}/reviews`,
    });
    expect(initialGet.statusCode).toBe(200);
    expect(initialGet.json()).toEqual({
      reviews: [],
      stats: {
        averageLeaves: 0,
        totalReviews: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    });

    // 2. POST without Auth header should return 401
    const unauthPost = await app.inject({
      method: "POST",
      url: `/v1/restaurants/${restaurantId}/reviews`,
      payload: {
        leavesScore: 5,
        comment: "Amazing food",
      },
    });
    expect(unauthPost.statusCode).toBe(401);

    // 3. POST with invalid score should return 400
    const fakeToken = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(
      JSON.stringify({
        sub: "user-uuid-1",
        email: "carla@example.com",
        user_metadata: { full_name: "Carla Puig Serra" },
      }),
    ).toString("base64url")}.fake_sig`;

    const invalidPost = await app.inject({
      method: "POST",
      url: `/v1/restaurants/${restaurantId}/reviews`,
      headers: {
        authorization: `Bearer ${fakeToken}`,
      },
      payload: {
        leavesScore: 6, // max is 5
      },
    });
    expect(invalidPost.statusCode).toBe(400);

    // 4. POST with valid score (5 leaves) and comment
    const validPost = await app.inject({
      method: "POST",
      url: `/v1/restaurants/${restaurantId}/reviews`,
      headers: {
        authorization: `Bearer ${fakeToken}`,
      },
      payload: {
        leavesScore: 5,
        comment: "Tot 100% vegà i deliciós!",
        userName: "Una altra persona",
      },
    });
    expect(validPost.statusCode).toBe(200);
    const postPayload = validPost.json();
    expect(postPayload.review).toMatchObject({
      restaurantId,
      userId: "user-uuid-1",
      // Its own handle: not the name in the request, and not the full name either.
      userName: "carla",
      leavesScore: 5,
      comment: "Tot 100% vegà i deliciós!",
    });
    expect(postPayload.stats).toEqual({
      averageLeaves: 5,
      totalReviews: 1,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
    });

    // 5. GET reviews should now show the newly added review
    const afterPostGet = await app.inject({
      method: "GET",
      url: `/v1/restaurants/${restaurantId}/reviews`,
    });
    expect(afterPostGet.statusCode).toBe(200);
    expect(afterPostGet.json().reviews).toHaveLength(1);

    // 6. DELETE review by the author
    const deleteRes = await app.inject({
      method: "DELETE",
      url: `/v1/restaurants/${restaurantId}/reviews`,
      headers: {
        authorization: `Bearer ${fakeToken}`,
      },
    });
    expect(deleteRes.statusCode).toBe(200);
    expect(deleteRes.json()).toMatchObject({
      deleted: true,
      stats: {
        averageLeaves: 0,
        totalReviews: 0,
      },
    });

    await app.close();
  });

  it("reanalyzes an existing menu draft using high accuracy", async () => {
    const memoryRepo = new MemoryRepository();
    const mockAnalyzer: MenuAnalyzer = {
      analyze: vi.fn().mockImplementation(async (draft) => ({
        ...draft,
        status: "ready" as const,
        sections: [
          {
            id: "sec-reanalyzed",
            name: "Mains",
            nameCa: "Principals",
            items: [],
          },
        ],
      })),
    };
    const app = await buildApp(memoryRepo, mockAnalyzer);
    const form = new FormData();
    form.append("files", new Blob(["Mock menu text"], { type: "text/plain" }), "menu.txt");
    const createRes = await app.inject({
      method: "POST",
      url: "/v1/menus/analyses",
      payload: form,
    });
    expect([200, 202]).toContain(createRes.statusCode);
    const created = createRes.json() as { id: string; editToken: string };

    const reanalyzeRes = await app.inject({
      method: "POST",
      url: `/v1/menus/${created.id}/reanalyze?token=${created.editToken}&highAccuracy=true`,
    });
    expect(reanalyzeRes.statusCode).toBe(200);
    const reanalyzed = reanalyzeRes.json() as { status: string; sections: unknown[] };
    expect(reanalyzed.status).toBe("ready");
    expect(mockAnalyzer.analyze).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { highAccuracy: true },
    );

    await app.close();
  });
});
