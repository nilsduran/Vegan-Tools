import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import { CommunityEdits, MemoryCommunityEditStore } from "./community-edits.js";
import { DAILY_REPORT_LIMIT, MemoryDishReportStore, type DishReportStore } from "./dish-reports.js";
import { MemoryRestaurantMenuCache } from "./restaurant-menu-cache.js";

const bar: RestaurantCandidate = {
  id: "node-1", name: "Bar Manolo", address: "Carrer Inventat, 1, Barcelona", latitude: 41.4, longitude: 2.1,
  mapUrl: "https://openstreetmap.org", provider: "openstreetmap",
};
const menu: MenuDraft = {
  id: "menu-1", editToken: "secret", status: "ready", restaurantName: "Bar Manolo", sourceLabel: "Web", sourceUrl: "https://bar.example/carta",
  sourceFiles: [], sourceCapturedAt: "2026-12-29T00:00:00Z", originalLanguage: "ca", createdAt: "2026-12-29T00:00:00Z", originalDeleteAt: "2026-12-29T00:00:00Z",
  sections: [{ id: "s", name: "Tapes", items: [{ id: "d", originalName: "Croquetes de bolets", name: "Croquetes", description: "", price: "", verdict: "vegan", reason: "", modifications: [] }] }],
};
const URL_OF_DISH = "/v1/menus/menu-1/dishes/d/report";

async function testApp(dishReports: DishReportStore = new MemoryDishReportStore()) {
  const cache = new MemoryRestaurantMenuCache();
  await cache.save(bar, menu);
  const app = await buildApp({
    dishReports,
    restaurantMenuCache: cache,
    communityEdits: new CommunityEdits(new MemoryCommunityEditStore()),
    verifyToken: async () => ({ id: "ana" }) as never,
  });
  const report = (payload: object, url = URL_OF_DISH) =>
    app.inject({ method: "POST", url, payload, headers: { authorization: "Bearer ana", "x-forwarded-for": "203.0.113.9" } });
  return { app, report };
}

describe("reporting a wrongly classified dish", () => {
  it("keeps the place, the dish and the verdict shown, and nothing about who sent it", async () => {
    const store = new MemoryDishReportStore();
    const { app, report } = await testApp(store);
    const menuNow = async () => (await app.inject({ url: `/v1/restaurants/${bar.id}/menu` })).json().sections;
    const before = await menuNow();
    const response = await report({ verdict: "probably_vegan", note: " Porten llet ", restaurantId: bar.id });
    expect(response.statusCode).toBe(201);
    expect(store.reports).toEqual([{
      placeId: "node-1", placeName: "Bar Manolo", menuId: "menu-1", menuUrl: "https://bar.example/carta",
      section: "Tapes", dish: "Croquetes de bolets", verdict: "probably_vegan", note: "Porten llet", createdAt: expect.any(Number),
    }]);
    expect(await menuNow()).toEqual(before);
    await app.close();
  });

  it("does not need an account", async () => {
    const store = new MemoryDishReportStore();
    const { app } = await testApp(store);
    const response = await app.inject({ method: "POST", url: URL_OF_DISH, payload: { verdict: "vegan", restaurantId: bar.id } });
    expect(response.statusCode).toBe(201);
    expect(store.reports).toHaveLength(1);
    await app.close();
  });

  it("only accepts dishes that are in the menu", async () => {
    const store = new MemoryDishReportStore();
    const { app, report } = await testApp(store);
    expect((await report({ verdict: "vegan", restaurantId: bar.id }, "/v1/menus/menu-1/dishes/other/report")).statusCode).toBe(404);
    expect((await report({ verdict: "vegan" })).statusCode).toBe(404);
    expect((await report({ verdict: "delicious", restaurantId: bar.id })).statusCode).toBe(400);
    expect(store.reports).toEqual([]);
    await app.close();
  });

  it("does not say that it was sent when it was not kept", async () => {
    const broken = await testApp({ add: async () => { throw new Error("no table"); } });
    expect((await broken.report({ verdict: "vegan", restaurantId: bar.id })).statusCode).toBe(503);
    await broken.app.close();

    const full = new MemoryDishReportStore();
    const { app, report } = await testApp(full);
    for (let i = 0; i < DAILY_REPORT_LIMIT; i += 1) await full.add({ placeName: "x", menuId: "m", section: "s", dish: "d", verdict: "vegan" });
    expect((await report({ verdict: "vegan", restaurantId: bar.id })).statusCode).toBe(429);
    await app.close();
  });
});
