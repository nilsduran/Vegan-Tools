import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MemoryRestaurantMenuCache,
  SupabaseRestaurantMenuCache,
  type SavedRestaurant,
} from "./restaurant-menu-cache.js";

function fakeSupabase() {
  const cacheMap = new Map<string, { restaurant: RestaurantCandidate; menu: MenuDraft; updated_at: string }>();
  const fetchMock = vi.fn(async (
    input: string | URL | Request,
    init: RequestInit = {},
  ) => {
    const url = input instanceof URL
      ? input
      : new URL(typeof input === "string" ? input : input.url);
    const method = init.method ?? "GET";

    if (method === "POST") {
      const body = JSON.parse(String(init.body)) as {
        restaurant_key: string;
        restaurant: RestaurantCandidate;
        menu: MenuDraft;
        updated_at: string;
      };
      cacheMap.set(body.restaurant_key, {
        restaurant: body.restaurant,
        menu: body.menu,
        updated_at: body.updated_at,
      });
      return new Response(null, { status: 204 });
    }

    // Like PostgREST: a column that is not in the table is an error, not an empty answer.
    const columns = url.searchParams.get("select")?.split(",") ?? [];
    if (columns.some((column) => !["restaurant_key", "restaurant", "menu", "updated_at"].includes(column))) {
      return Response.json({ code: "42703" }, { status: 400 });
    }
    const key = url.searchParams.get("restaurant_key")?.replace(/^eq\./, "");
    const since = url.searchParams.get("updated_at")?.replace(/^gte\./, "") ?? "";
    const brandKey = url.searchParams.get("restaurant->>brandKey")?.replace(/^eq\./, "");
    const rows = [...cacheMap.entries()]
      .filter(([, row]) => brandKey === undefined || (row.restaurant as SavedRestaurant).brandKey === brandKey)
      .filter(([rowKey, row]) =>
        (key === undefined || rowKey === key) && row.updated_at >= since &&
        (["latitude", "longitude"] as const).every((axis) =>
          url.searchParams.getAll(`restaurant->${axis}`).every((filter) => {
            const [operator, value] = [filter.slice(0, 3), Number(filter.slice(4))];
            return operator === "gte" ? row.restaurant[axis] >= value : row.restaurant[axis] <= value;
          })))
      .map(([, row]) => row)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return Response.json(rows);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, cacheMap };
}

describe("RestaurantMenuCache database persistence", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("persists and retrieves cached restaurant menus in MemoryRestaurantMenuCache", async () => {
    const cache = new MemoryRestaurantMenuCache();
    const restaurant: RestaurantCandidate = {
      id: "rest-1",
      name: "Vegan Garden",
      address: "Carrer Nou, 10",
      latitude: 41.38,
      longitude: 2.17,
      mapUrl: "https://foursquare.com/v/rest-1",
      provider: "foursquare",
    };
    const menu: MenuDraft = {
      id: "menu-1",
      editToken: "private-token",
      status: "ready",
      restaurantName: "Vegan Garden",
      sourceLabel: "Uploaded menu",
      sourceFiles: [],
      sourceCapturedAt: new Date().toISOString(),
      originalLanguage: "ca",
      sections: [
        {
          id: "sec-1",
          name: "Starters",
          nameCa: "Entrants",
          items: [
            {
              id: "item-1",
              name: "Hummus",
              nameCa: "Hummus",
              originalName: "Hummus casolà",
              description: "Chickpea dip with pita",
              descriptionCa: "Cigrons amb pa de pita",
              price: "6.50",
              verdict: "vegan",
              reason: "Plant-based",
              modifications: [],
            },
          ],
        },
      ],
      createdAt: new Date().toISOString(),
      originalDeleteAt: new Date().toISOString(),
    };

    await cache.save(restaurant, menu);
    const listed = await cache.list();

    expect(listed).toHaveLength(1);
    expect(listed[0]?.restaurant.name).toBe("Vegan Garden");
    expect(listed[0]?.menu.editToken).toBe("cached");
    expect(listed[0]?.menu.sections[0]?.nameCa).toBe("Entrants");
    expect(listed[0]?.menu.sections[0]?.items[0]?.descriptionCa).toBe("Cigrons amb pa de pita");
  });

  it("persists and lists cached menus using SupabaseRestaurantMenuCache", async () => {
    const { fetchMock, cacheMap } = fakeSupabase();
    const cache = new SupabaseRestaurantMenuCache(
      "https://project.supabase.co",
      "sb_secret_test_key",
    );

    const restaurant: RestaurantCandidate = {
      id: "rest-2",
      name: "Green Bite",
      address: "Gran Via, 500",
      latitude: 41.39,
      longitude: 2.16,
      mapUrl: "https://www.openstreetmap.org/node/rest-2",
      provider: "openstreetmap",
    };
    const menu: MenuDraft = {
      id: "menu-2",
      editToken: "private-token-2",
      status: "ready",
      restaurantName: "Green Bite",
      sourceLabel: "Website menu",
      sourceFiles: [],
      sourceCapturedAt: new Date().toISOString(),
      originalLanguage: "en",
      sections: [],
      createdAt: new Date().toISOString(),
      originalDeleteAt: new Date().toISOString(),
    };

    await cache.save(restaurant, menu);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const results = await cache.list();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results).toHaveLength(1);
    expect(results[0]?.restaurant.name).toBe("Green Bite");
    expect(results[0]?.menu.editToken).toBe("cached");

    // Until December 2026 this read asked for columns that do not exist, so every menu was
    // analysed again each time.
    const cached = await cache.get(restaurant);
    expect(cached?.menu.restaurantName).toBe("Green Bite");
    expect(cached?.menu.editToken).toBe("cached");
    expect(await cache.get({ ...restaurant, id: "another" })).toBeUndefined();

    // Analysed before vegan dishes had their second review: read again, not served.
    cacheMap.get("rest-2")!.updated_at = "2026-10-08T10:00:00.000Z";
    expect(await cache.get(restaurant)).toBeUndefined();
  });

  it("reports a failed read instead of passing it off as an empty cache", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ message: "no" }, { status: 400 })));
    const cache = new SupabaseRestaurantMenuCache("https://project.supabase.co", "sb_secret_test_key");
    await expect(cache.get({ id: "x", name: "", address: "" } as RestaurantCandidate)).rejects.toThrow("400");
  });

  const place = (over: Partial<RestaurantCandidate> = {}): RestaurantCandidate => ({
    id: "osm-N-1", name: "Café Verd", address: "", latitude: 41.4, longitude: 2.15, mapUrl: "", provider: "openstreetmap", ...over,
  });
  const readyMenu = {
    id: "m", editToken: "secret", status: "ready", restaurantName: "Café Verd", sourceLabel: "", sourceFiles: [],
    sourceCapturedAt: "2026-12-22T10:00:00Z", originalLanguage: "ca", createdAt: "2026-12-22T10:00:00Z", originalDeleteAt: "2026-12-22T10:00:00Z",
    sections: [{ id: "s", name: "Plats", items: [] }],
  } as unknown as MenuDraft;

  it.each(["memory", "supabase"])("finds a saved menu by id, or by name and position (%s)", async (kind) => {
    if (kind === "supabase") fakeSupabase();
    const cache = kind === "supabase" ? new SupabaseRestaurantMenuCache("https://project.supabase.co", "key") : new MemoryRestaurantMenuCache();
    await cache.save(place(), readyMenu);

    expect((await cache.get(place()))?.menu.editToken).toBe("cached");
    expect(await cache.get(place({ id: "geoapify-9", name: "Cafe Verd", latitude: 41.401 }))).toBeDefined();
    expect(await cache.get(place({ id: "geoapify-9", name: "Cafe Blau" }))).toBeUndefined();
    // Another branch of the same chain is another place.
    expect(await cache.get(place({ id: "geoapify-9", latitude: 41.41 }))).toBeUndefined();
    expect(await cache.get(place({ id: "unknown", latitude: 0, longitude: 0 }))).toBeUndefined();
  });

  it.each(["memory", "supabase"])("finds the menu of a brand by its key (%s)", async (kind) => {
    if (kind === "supabase") fakeSupabase();
    const cache = kind === "supabase" ? new SupabaseRestaurantMenuCache("https://project.supabase.co", "key") : new MemoryRestaurantMenuCache();
    const brandKey = "verd i bo & fills|verd.example/?local=2+3|";
    await cache.save({ ...place(), brandKey }, readyMenu);
    await cache.save(place({ id: "osm-N-2", latitude: 41.5 }), readyMenu);
    expect((await cache.getBrand(brandKey))?.restaurant.id).toBe("osm-N-1");
    expect(await cache.getBrand("verd i bo|verd.example|")).toBeUndefined();
  });

  it("does not serve menus saved while places with vegan options counted as vegan", async () => {
    const { cacheMap } = fakeSupabase();
    const cache = new SupabaseRestaurantMenuCache("https://project.supabase.co", "key");
    const row = { restaurant: place({ isVegan: true }), menu: readyMenu, updated_at: "2026-11-20T10:00:00Z" };
    cacheMap.set("osm-n-1", row);
    expect(await cache.get(place())).toBeUndefined();
    // The label of Geoapify places was wrong until 07:55 UTC that day.
    cacheMap.set("osm-n-1", { ...row, updated_at: "2026-12-22T06:00:00Z" });
    expect(await cache.get(place())).toBeUndefined();
    cacheMap.set("osm-n-1", { ...row, updated_at: "2026-12-23T10:00:00Z" });
    expect(await cache.get(place())).toBeDefined();
  });
});
