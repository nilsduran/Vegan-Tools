import type { DietVerdict, MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";
import { brandMenuKey, sameBrandName } from "./brand-menu.js";
import { CommunityEdits, dishKey, MemoryCommunityEditStore } from "./community-edits.js";
import { CURATED_RESTAURANTS } from "./curated-restaurants.js";
import { KnownRestaurants } from "./known-restaurants.js";
import { MemoryRestaurantMenuCache } from "./restaurant-menu-cache.js";
import { findBrandMenu, findSharedMenu } from "./shared-menu.js";
import { MemoryRepository } from "./store.js";

const place = (id: string, latitude: number, websiteUrl: string | undefined, name = "Verd i Bo"): RestaurantCandidate => ({
  id, name, address: "", latitude, longitude: 2.17, websiteUrl, provider: "openstreetmap", mapUrl: "https://www.openstreetmap.org/",
});
const born = place("node-1", 41.38, "https://verdibo.example/");
const gracia = place("node-2", 41.41, "https://www.verdibo.example/ca/?utm_source=maps");

const menuWith = (dishes: Record<string, DietVerdict>): MenuDraft => ({
  id: "m", editToken: "", status: "ready", restaurantName: "Verd i Bo", sourceLabel: "Restaurant website", sourceFiles: [],
  sourceCapturedAt: "2026-12-27T00:00:00Z", originalLanguage: "ca", createdAt: "2026-12-27T00:00:00Z", originalDeleteAt: "2026-12-27T00:00:00Z",
  sections: [{ id: "s", name: "Plats", items: Object.entries(dishes).map(([name, verdict]) => ({
    id: name, originalName: name, name, description: "", price: "", verdict, reason: "", modifications: [],
  })) }],
});
const verdicts = (menu: MenuDraft | undefined) =>
  menu && Object.fromEntries(menu.sections[0]!.items.map((item) => [item.name, item.verdict]));

describe("brandMenuKey", () => {
  it("is the same for places with one name and one page", () => {
    expect(brandMenuKey(born)).toBeTruthy();
    expect(brandMenuKey(gracia)).toBe(brandMenuKey(born));
  });

  it("tells apart a page of its own, another diet and a place without a website", () => {
    const others = [
      brandMenuKey({ ...born, websiteUrl: "https://verdibo.example/restaurants/gracia" }),
      brandMenuKey({ ...born, websiteUrl: "https://verdibo.example/?local=2" }),
      brandMenuKey(born, { isVegan: true }),
    ];
    expect(new Set([brandMenuKey(born), ...others]).size).toBe(4);
    expect(brandMenuKey({ ...born, websiteUrl: undefined })).toBeUndefined();
    expect(brandMenuKey({ ...born, websiteUrl: "https://" })).toBeUndefined();
  });
});

describe("sameBrandName", () => {
  it("accepts a branch that adds its location, and only that", () => {
    expect(sameBrandName("Ribs", "Ribs Lleida")).toBe(true);
    expect(sameBrandName("Ribs Doctor Fleming", "Ribs")).toBe(true);
    expect(sameBrandName("SandwiChez", "SandwiChez Gràcia")).toBe(true);
    expect(sameBrandName("Verd i Bo", "Verd i Bo")).toBe(true);
    expect(sameBrandName("Verd i Bo", "Altre Cosa")).toBe(false);
    expect(sameBrandName("Bar Ribs", "Ribs")).toBe(false);
    expect(sameBrandName("", "Ribs")).toBe(false);
  });
});

describe("the menu of a brand", () => {
  const edits = new CommunityEdits(new MemoryCommunityEditStore(), 0);

  it("never gives the menu of a 100% vegan venue to a place that is not known to be one", async () => {
    const vegan = CURATED_RESTAURANTS.find(({ isVegan, websiteUrl }) => isVegan && websiteUrl)!;
    const cache = new MemoryRestaurantMenuCache();
    await cache.save({ ...vegan, brandKey: brandMenuKey(vegan, { isVegan: true }) }, menuWith({ Hamburguesa: "vegan" }));
    const namesake = { ...vegan, id: "node-9", latitude: vegan.latitude + 1, isVegan: true };
    expect(await findBrandMenu(namesake, cache, await edits.current())).toBeUndefined();
    expect(await findBrandMenu(vegan, cache, await edits.current())).toBeTruthy();
  });

  it("goes through today's rules and carries the corrections of the place where it was read", async () => {
    const own = new CommunityEdits(new MemoryCommunityEditStore(), 0);
    const cache = new MemoryRestaurantMenuCache();
    await cache.save({ ...born, brandKey: brandMenuKey(born) }, menuWith({ "Crema amb pernil": "vegan", Falafel: "vegan" }));
    await own.add({ place: born, dish: dishKey("Falafel"), userId: "ana", changes: { dish: { verdict: "vegetarian", reason: "Porta iogurt", modifications: [], section: "plats" } } });
    const brand = await findSharedMenu(gracia.id, cache, await own.current(), gracia);
    expect(verdicts(brand?.menu)).toEqual({ "Crema amb pernil": "non_vegetarian", Falafel: "vegetarian" });
    expect(brand?.menu.brandMenu).toBe(true);
    // Correcting it from here corrects the brand's.
    expect(brand?.place.id).toBe(born.id);
  });

  it("gives way to the place's own menu", async () => {
    const cache = new MemoryRestaurantMenuCache();
    await cache.save({ ...born, brandKey: brandMenuKey(born) }, menuWith({ Falafel: "vegan" }));
    await cache.save(gracia, menuWith({ Canelons: "vegan" }));
    const own = await findSharedMenu(gracia.id, cache, await edits.current(), gracia);
    expect(verdicts(own?.menu)).toEqual({ Canelons: "probably_vegan" });
    expect(own?.menu.brandMenu).toBeUndefined();
  });
});

describe("reading the menus of a brand", () => {
  afterEach(() => vi.restoreAllMocks());

  async function start(known: RestaurantCandidate[], websiteFound?: string) {
    const read: string[] = [];
    vi.spyOn(KnownRestaurants.prototype, "get").mockImplementation((id) => known.find((item) => item.id === id));
    vi.spyOn(KnownRestaurants.prototype, "isOwnWebsite").mockImplementation((id) => known.some((item) => item.id === id));
    const app = await buildApp({
      repo: new MemoryRepository(),
      menuAnalyzer: { analyze: async (menu) => ({ ...menu, ...menuWith({ Falafel: "vegan" }), id: menu.id, editToken: menu.editToken }) },
      menuDiscoverer: { discover: async (url) => {
        read.push(url);
        return { sourceUrl: url, upload: { filename: "menu.txt", mimetype: "text/plain", buffer: Buffer.from("menu") } };
      } },
      restaurantWebsiteFinder: { find: async () => websiteFound },
      restaurantMenuCache: new MemoryRestaurantMenuCache(),
    });
    const discover = async (restaurant: RestaurantCandidate) => {
      const answer = await app.inject({ method: "POST", url: "/v1/menus/discover", payload: { restaurant } });
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { status: answer.statusCode, menu: answer.json() as MenuDraft };
    };
    return { app, read, discover };
  }

  it("reads it once, and says that it is the brand's", async () => {
    const { app, read, discover } = await start([born, gracia]);
    expect((await discover(born)).status).toBe(202);
    const second = await discover(gracia);
    expect(second.status).toBe(200);
    expect(second.menu.brandMenu).toBe(true);
    expect((await discover(born)).menu.brandMenu).toBeUndefined();
    const page = await app.inject({ method: "GET", url: `/v1/restaurants/${gracia.id}/menu` });
    expect(page.json().brandMenu).toBe(true);
    expect(read).toHaveLength(1);
    await app.close();
  });

  it("finds it too when the website had to be looked for", async () => {
    const without = place("node-3", 41.43, undefined);
    const { app, read, discover } = await start([born, without], born.websiteUrl);
    await discover(born);
    expect((await discover(without)).menu.brandMenu).toBe(true);
    expect(read).toHaveLength(1);
    await app.close();
  });

  it("reads the page of a place that has its own", async () => {
    const own = place("node-4", 41.43, "https://verdibo.example/restaurants/sants");
    const { app, read, discover } = await start([born, own]);
    await discover(born);
    expect((await discover(own)).status).toBe(202);
    expect(read).toEqual([born.websiteUrl, own.websiteUrl]);
    await app.close();
  });

  it("does not share a menu for a place that the server does not know", async () => {
    const { app, read, discover } = await start([gracia]);
    await discover(born);
    expect((await discover(gracia)).status).toBe(202);
    expect(read).toHaveLength(2);
    await app.close();
  });
});
