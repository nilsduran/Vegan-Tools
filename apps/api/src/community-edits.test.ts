import type { MenuDraft, ProductResult, RestaurantCandidate } from "@vegan-tools/domain";
import { CLASSIFIER_VERSION, getRestaurantDiet } from "@vegan-tools/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";
import type { TokenVerifier } from "./auth.js";
import {
  type CommunityEdit,
  CommunityEdits,
  DAILY_EDIT_LIMIT,
  type EditChanges,
  EditSnapshot,
  MemoryCommunityEditStore,
  dishKey,
} from "./community-edits.js";
import { CURATED_RESTAURANTS } from "./curated-restaurants.js";
import type { MenuAnalyzer } from "./menu-analyzer.js";
import { MemoryRestaurantMenuCache } from "./restaurant-menu-cache.js";
import { MemoryRepository } from "./store.js";

const bar: RestaurantCandidate = {
  id: "node-1", name: "Bar Manolo", address: "Carrer Inventat, 1, Barcelona", latitude: 41.4, longitude: 2.1,
  mapUrl: "https://openstreetmap.org", provider: "openstreetmap", tags: ["restaurant"],
};
const vegan: RestaurantCandidate = { ...bar, isVegan: true, isVegetarian: true, isFeatured: true, cuisine: "vegan", tags: ["vegan", "vegetarian", "pizza"] };

function snapshot(changes: EditChanges[], place = bar) {
  return new EditSnapshot(changes.map((change, i): CommunityEdit => ({
    id: i + 1, place, userId: "ana", changes: change, createdAt: "2026-12-24T00:00:00Z",
  })));
}

describe("what everyone sees after people's corrections", () => {
  it("closes a place under the longer name that the bundled list gives it", () => {
    const listed = { ...bar, id: "overture-1", provider: "overture" as const, name: `Restaurante ${bar.name}` };
    expect(snapshot([{ closed: true }]).place(listed).closed).toBe(true);
    // Only a closure crosses names, and only to or from the list.
    expect(snapshot([{ diet: "vegan" }]).place(listed).restaurant.isVegan).toBeUndefined();
    expect(snapshot([{ closed: true }]).place({ ...listed, id: "osm-N-2" }).closed).toBe(false);
  });

  it("uses the last correction of each field and can remove a website", () => {
    const { restaurant } = snapshot([
      { name: "Bar Manolu", websiteUrl: "https://a.example" },
      { name: "Bar Manolo Nou" },
      { websiteUrl: "" },
    ]).place({ ...bar, websiteUrl: "https://old.example" });
    expect(restaurant).toMatchObject({ name: "Bar Manolo Nou", address: bar.address });
    expect(restaurant.websiteUrl).toBeUndefined();
  });

  it("lowers a vegan place with one account, with nothing left that says vegan", () => {
    const { restaurant } = snapshot([{ diet: "veg_friendly" }]).place(vegan);
    expect(restaurant).toMatchObject({ isVegan: false, isVegetarian: false, isFeatured: false, tags: ["pizza"] });
    expect(getRestaurantDiet(restaurant)).toBeUndefined();
    expect(getRestaurantDiet(snapshot([{ diet: "vegetarian" }]).place(vegan).restaurant)).toBe("vegetarian");
  });

  it("believes the last person who says what the place is", () => {
    const diet = (...diets: Array<EditChanges["diet"]>) => getRestaurantDiet(snapshot(diets.map((d) => ({ diet: d }))).place(bar).restaurant);
    expect(diet("vegan")).toBe("all_vegan");
    expect(diet("vegan", "vegetarian")).toBe("vegetarian");
    expect(diet("veg_friendly", "vegan")).toBe("all_vegan");
  });

  it("does not take a new name with 'vegan' in it as proof", () => {
    expect(getRestaurantDiet(snapshot([{ name: "Vegan Manolo" }]).place(bar).restaurant)).toBeUndefined();
    const added = snapshot([{ added: true, address: "Barcelona" }], { ...bar, id: "custom-1", name: "100% Vegan Grill" });
    expect(getRestaurantDiet(added.place(added.added()[0]!).restaurant)).toBeUndefined();
    // What the provider's own name hints at stays when something else is corrected.
    expect(getRestaurantDiet(snapshot([{ openingHours: "24/7" }]).place({ ...bar, name: "Vegan Manolo" }).restaurant)).toBe("vegan_options");
  });

  it("closes a place whatever provider returns it, and not its namesakes elsewhere", () => {
    const other = { ...bar, id: "geoapify-9", latitude: 41.4005 };
    const far = { ...bar, id: "node-2", latitude: 41.5 };
    expect(snapshot([{ closed: true }]).places([bar, other, far])).toEqual([far]);
  });

  it("does not turn what a name suggests into something people said", () => {
    const vegan = { ...bar, name: "Vegan Friendly Café" };
    expect(snapshot([{ address: "Carrer Nou, 2" }], vegan).place(vegan).restaurant.isVegan).toBeUndefined();
  });

  it("corrects the right dish, in any alphabet and when two have the same name", () => {
    const dish = (id: string, name: string) => ({ ...menu.sections[0]!.items[0]!, id, name, originalName: name });
    const ramen = { ...menu, sections: [{ id: "a", name: "Carn", items: [dish("1", "味噌ラーメン (L)"), dish("2", "豚骨ラーメン (L)"), dish("3", "Croquetes")] }, { id: "b", name: "Vegà", items: [dish("4", "Croquetes")] }] } as MenuDraft;
    const shown = (name: string, verdict: "vegan" | "non_vegetarian", section: string) =>
      new EditSnapshot([{ id: 1, place: bar, createdAt: "", dish: dishKey(name), changes: { dish: { verdict, reason: "", modifications: [], section: dishKey(section) } } }])
        .menu(bar, { ...ramen, sections: ramen.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, verdict: "unknown" as const })) })) })
        .sections.flatMap(({ items }) => items.map((i) => i.verdict));
    expect(shown("味噌ラーメン (L)", "vegan", "Carn")).toEqual(["vegan", "unknown", "unknown", "unknown"]);
    expect(shown("Croquetes", "vegan", "Vegà")).toEqual(["unknown", "unknown", "unknown", "vegan"]);
    // The section has another name now: only a warning reaches both.
    expect(shown("Croquetes", "vegan", "Tapes")).toEqual(["unknown", "unknown", "unknown", "unknown"]);
    expect(shown("Croquetes", "non_vegetarian", "Tapes")).toEqual(["unknown", "unknown", "non_vegetarian", "non_vegetarian"]);
  });

  it("shows a change to whoever made it even if the database stops answering right after", async () => {
    const store = new MemoryCommunityEditStore();
    const edits = new CommunityEdits(store);
    store.list = async () => { throw new Error("down"); };
    await edits.add({ place: bar, userId: "ana", changes: { closed: true } });
    const current = await edits.current();
    expect(current.place(bar).closed).toBe(true);
    expect(current.complete).toBe(false);
  });

  it("keeps the last changes known when the database does not answer", async () => {
    const store = new MemoryCommunityEditStore();
    const edits = new CommunityEdits(store, 0);
    await edits.add({ place: bar, userId: "ana", changes: { name: "Nou" } });
    await edits.current();
    store.list = async () => { throw new Error("down"); };
    const onError = vi.fn();
    expect((await edits.current(onError)).place(bar).restaurant.name).toBe("Nou");
    expect(onError).toHaveBeenCalled();
  });
});

const verifyToken: TokenVerifier = async (token) => (["ana", "biel"].includes(token) ? { id: token, name: token, username: token } : undefined);
const as = (user: string) => ({ authorization: `Bearer ${user}` });

const menu: MenuDraft = {
  id: "menu-1", editToken: "cached", status: "ready", restaurantName: bar.name, sourceFiles: [],
  createdAt: "2026-12-24T00:00:00Z", sourceCapturedAt: "2026-12-24T00:00:00Z",
  sections: [{ id: "s", name: "Plats", items: [{
    id: "d", originalName: "Croquetes d'espinacs", name: "Croquetes d'espinacs", description: "", price: "",
    verdict: "vegan", reason: "", modifications: [],
  }] }],
} as unknown as MenuDraft;

const analyzer = { analyze: vi.fn<MenuAnalyzer["analyze"]>(async (draft) => ({ ...draft, ...menu, id: draft.id, editToken: draft.editToken })) };

async function testApp() {
  const store = new MemoryCommunityEditStore();
  const cache = new MemoryRestaurantMenuCache();
  const repo = new MemoryRepository();
  const app = await buildApp({ repo, verifyToken, communityEdits: new CommunityEdits(store), restaurantMenuCache: cache, menuAnalyzer: analyzer });
  const get = async (url: string) => (await app.inject({ url })).json();
  const post = (user: string | undefined, url: string, payload: object) =>
    app.inject({ method: "POST", url, headers: user ? as(user) : {}, payload });
  return { app, repo, store, cache, get, post };
}

const curated = CURATED_RESTAURANTS.find((venue) => venue.isFeatured && venue.websiteUrl)!;
const near = `latitude=${curated.latitude}&longitude=${curated.longitude}`;

/** Nominatim: an address with a street, a town alone, or nothing. */
function stubNominatim(answer: unknown[] | undefined) {
  vi.stubGlobal("fetch", vi.fn(async () => (answer ? Response.json(answer) : new Response("", { status: 500 }))));
}
const street = { lat: "41.40000", lon: "2.10000", display_name: "x", address: { road: "Carrer Inventat", house_number: "1", city: "Barcelona" } };

describe("correcting a restaurant for everyone", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows one account's correction to everybody", async () => {
    const { app, get, post } = await testApp();
    const response = await post("ana", `/v1/restaurants/${curated.id}/edit`, { address: "Carrer Nou, 2, Barcelona" });
    expect(response.json()).toMatchObject({ closed: false, restaurant: { address: "Carrer Nou, 2, Barcelona" } });
    expect(await get(`/v1/restaurants/${curated.id}`)).toMatchObject({ address: "Carrer Nou, 2, Barcelona", isVegan: true });
    expect(await get("/v1/restaurants/curated/changes")).toMatchObject({ closed: [], restaurants: [{ id: curated.id, address: "Carrer Nou, 2, Barcelona" }] });
    await app.close();
  });

  it("saves the opening hours in one format, and refuses what it does not understand", async () => {
    const { app, store, post } = await testApp();
    const edit = (openingHours: string) => post("ana", `/v1/restaurants/${curated.id}/edit`, { openingHours });
    const refused = await edit("Obrim els migdies");
    expect(refused.statusCode).toBe(400);
    expect(refused.json().code).toBe("INVALID_OPENING_HOURS");
    expect(await store.list()).toHaveLength(0);
    expect((await edit("De dilluns a dijous 13.00-16.00; Dg tancat")).json().restaurant.openingHours).toBe("Mo-Th 13:00-16:00; Su off");
    expect((await edit("")).json().restaurant.openingHours).toBeUndefined();
    await app.close();
  });

  it("closes a place for everybody", async () => {
    const { app, get, post } = await testApp();
    expect((await post("ana", `/v1/restaurants/${curated.id}/edit`, { permanentlyClosed: true })).json().closed).toBe(true);
    expect(await get(`/v1/restaurants/${curated.id}`)).toMatchObject({ code: "RESTAURANT_CLOSED" });
    expect((await get(`/v1/restaurants/curated?${near}`)).map((r: RestaurantCandidate) => r.id)).not.toContain(curated.id);
    expect(await get("/v1/restaurants/curated/changes")).toEqual({ closed: [curated.id], restaurants: [] });
    await app.close();
  });

  it("stops featuring a place that is no longer vegan, until someone says that it is", async () => {
    const { app, get, post } = await testApp();
    const url = `/v1/restaurants/${curated.id}/edit`;
    const featured = async () => (await get(`/v1/restaurants/curated?${near}`)).some((r: RestaurantCandidate) => r.id === curated.id);
    await post("ana", url, { isVegan: false, isVegetarian: true });
    expect(await featured()).toBe(false);
    expect((await post("biel", url, { isVegan: true, isVegetarian: true })).json()).toMatchObject({ restaurant: { isVegan: true } });
    expect(await featured()).toBe(true);
    await app.close();
  });

  it("does not serve a menu read as all vegan once the place is not", async () => {
    const { app, cache, get, post } = await testApp();
    // Saved with another provider's id, which says nothing about the diet.
    const same = { ...curated, id: "geoapify-77", isVegan: undefined, isVegetarian: undefined, provider: "geoapify" } as RestaurantCandidate;
    await cache.save(same, menu);
    expect(await get("/v1/restaurants/geoapify-77/menu")).toMatchObject({ status: "ready" });
    expect(await get("/v1/restaurants/asante-bcn/menu")).toMatchObject({ status: "ready" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    for (const id of [curated.id, "asante-bcn"]) await post("ana", `/v1/restaurants/${id}/edit`, { isVegan: false, isVegetarian: false });
    expect(await get("/v1/restaurants/geoapify-77/menu")).toMatchObject({ code: "MENU_NOT_FOUND" });
    expect(await get("/v1/restaurants/asante-bcn/menu")).toMatchObject({ code: "MENU_NOT_FOUND" });
    await app.close();
  });

  it("does not share a menu if the place stopped being vegan while it was being read", async () => {
    const { app, cache, post } = await testApp();
    const save = vi.spyOn(cache, "save");
    const read = async (during?: () => Promise<unknown>) => {
      analyzer.analyze.mockImplementationOnce(async (draft) => {
        await during?.();
        return { ...draft, ...menu, id: draft.id, editToken: draft.editToken };
      });
      const boundary = "x";
      const part = (name: string, value: string, extra = "") => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"${extra}\r\n\r\n${value}\r\n`;
      const { id, editToken } = (await app.inject({
        method: "POST",
        url: "/v1/menus/analyses",
        headers: { ...as("ana"), "content-type": `multipart/form-data; boundary=${boundary}` },
        payload: part("restaurant", JSON.stringify(curated)) + part("files", "Plats", '; filename="c.txt"\r\nContent-Type: text/plain') + `--${boundary}--\r\n`,
      })).json();
      await vi.waitFor(async () => expect((await app.inject({ url: `/v1/menus/analyses/${id}?token=${editToken}` })).json().status).toBe("ready"));
    };
    await read();
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await read(() => post("biel", `/v1/restaurants/${curated.id}/edit`, { isVegan: false, isVegetarian: false }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(save).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it("never says that a change is saved when it is not", async () => {
    const { app, store, post } = await testApp();
    const url = `/v1/restaurants/${curated.id}/edit`;
    expect((await post("ana", url, {})).statusCode).toBe(400);
    store.add = async () => { throw new Error("relation does not exist"); };
    expect((await post("ana", url, { name: "Nou" })).statusCode).toBe(503);
    store.add = async () => false;
    expect((await post("ana", url, { name: "Nou" })).statusCode).toBe(429);
    stubNominatim(undefined);
    expect((await post("ana", "/v1/restaurants/node-404/edit", { name: "Nou" })).statusCode).toBe(404);
    await app.close();
  });

  it("adds a restaurant for everybody, once", async () => {
    const { app, get, post, store } = await testApp();
    const place = { name: "El Racó Nou", address: "Carrer Inventat 1, Barcelona" };
    stubNominatim([street]);
    expect((await post(undefined, "/v1/restaurants/custom", place)).statusCode).toBe(401);
    const created = await post("ana", "/v1/restaurants/custom", place);
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ name: "El Racó Nou", address: "Carrer Inventat, 1, Barcelona", latitude: 41.4, provider: "custom" });
    const { id } = created.json();
    expect((await post("biel", "/v1/restaurants/custom", place)).json().id).toBe(id);
    expect(store.edits).toHaveLength(1);

    expect(await get(`/v1/restaurants/${id}`)).toMatchObject({ id });
    const found = async (query: string) => {
      const results = await get(`/v1/restaurants/search?${query}`);
      return Array.isArray(results) && results.some((r: RestaurantCandidate) => r.id === id);
    };
    stubNominatim([]);
    expect(await found("q=raco%20nou&latitude=41.41&longitude=2.11")).toBe(true);
    expect(await found("q=restaurant&latitude=41.401&longitude=2.101&radius=1000")).toBe(true);
    expect(await found("q=restaurant&latitude=41.5&longitude=2.3&radius=1000")).toBe(false);
    expect(await found("q=raco%20nou&latitude=52.5&longitude=13.4")).toBe(false);
    await post("biel", `/v1/restaurants/${id}/edit`, { permanentlyClosed: true });
    stubNominatim([street]);
    expect((await post("ana", "/v1/restaurants/custom", place)).json()).toMatchObject({ code: "RESTAURANT_CLOSED" });
    await app.close();
  }, 30_000);

  it("does not guess where a restaurant is", async () => {
    const { app, post, store } = await testApp();
    const add = async () => (await post("ana", "/v1/restaurants/custom", { name: "El Racó Nou", address: "Barcelona" })).statusCode;
    stubNominatim([]);
    expect(await add()).toBe(422);
    stubNominatim([{ ...street, address: { city: "Barcelona" } }]);
    expect(await add()).toBe(422);
    stubNominatim(undefined);
    expect(await add()).toBe(503);
    expect(store.edits).toEqual([]);
    await app.close();
  }, 30_000);

  it("gives people their corrections, and keeps them without a name when the account goes", async () => {
    const { app, store, get, post } = await testApp();
    await post("ana", `/v1/restaurants/${curated.id}/edit`, { address: "Carrer Nou, 2, Barcelona", notes: "Soc l'Ana" });
    const exported = (await app.inject({ url: "/v1/users/me/export", headers: as("ana") })).json();
    expect(exported.corrections).toMatchObject([{ note: "Soc l'Ana" }]);
    expect((await app.inject({ method: "DELETE", url: "/v1/users/me", headers: as("ana") })).statusCode).toBe(200);
    expect(JSON.stringify(store.edits)).not.toContain("Ana");
    expect(store.edits[0]!.userId).toBeUndefined();
    expect((await get(`/v1/restaurants/${curated.id}`)).address).toBe("Carrer Nou, 2, Barcelona");
    await app.close();
  });

  it("counts every kind of change towards the daily limit", async () => {
    const { app, cache, post } = await testApp();
    await cache.save(bar, menu);
    for (let i = 0; i < DAILY_EDIT_LIMIT; i += 1) await post("ana", `/v1/restaurants/${curated.id}/edit`, { name: `Nom ${i}` });
    const dish = await post("ana", "/v1/menus/menu-1/dishes/d/feedback", { verdict: "non_vegetarian", restaurantId: bar.id });
    expect(dish.statusCode).toBe(429);
    await app.close();
  });
});

describe("correcting a dish for everyone", () => {
  const dishUrl = "/v1/menus/menu-1/dishes/d/feedback";
  const verdictOf = (value: MenuDraft) => value.sections[0]!.items[0]!.verdict;

  it("corrects a dish for everybody, in both directions, only with an account", async () => {
    const { app, cache, get, post } = await testApp();
    await cache.save(bar, menu);
    const url = `/v1/restaurants/${bar.id}/menu`;
    const lower = { verdict: "vegetarian", rawNote: "Porten llet", targetModification: "vegan", restaurantId: bar.id };
    expect((await post(undefined, dishUrl, lower)).statusCode).toBe(401);
    expect(verdictOf(await get(url))).toBe("probably_vegan"); // Croquettes, and the menu does not say that they are vegan.

    const saved = await post("ana", dishUrl, lower);
    expect(saved.json()).toMatchObject({ shared: true, updatedDish: { verdict: "vegetarian", modifiableTo: "vegan" } });
    expect(verdictOf(await get(url))).toBe("vegetarian");
    expect(verdictOf((await get("/v1/menus/recent"))[0].menu)).toBe("vegetarian");

    await post("biel", dishUrl, { verdict: "vegan", restaurantId: bar.id });
    const dish = (await get(url)).sections[0].items[0];
    expect(dish.verdict).toBe("vegan");
    expect(dish.modifiableTo).toBeUndefined();
    await app.close();
  });

  it("corrects the shared menu from someone's own copy of it", async () => {
    const { app, cache, get, post } = await testApp();
    await cache.save(bar, menu);
    const own = (await post("ana", "/v1/menus/discover", { restaurant: bar })).json() as MenuDraft;
    const url = `/v1/menus/${own.id}/dishes/d/feedback?token=${own.editToken}`;
    expect((await post("ana", url, { verdict: "non_vegetarian", restaurantId: bar.id })).json()).toMatchObject({ shared: true, menu: { id: own.id } });
    expect(verdictOf(await get(`/v1/restaurants/${bar.id}/menu`))).toBe("non_vegetarian");
    // Without an account the change stays in that copy.
    const visitor = (await post(undefined, "/v1/menus/discover", { restaurant: bar })).json() as MenuDraft;
    const theirs = `/v1/menus/${visitor.id}/dishes/d/feedback?token=${visitor.editToken}`;
    expect((await post(undefined, theirs, { verdict: "vegan", restaurantId: bar.id })).json()).toMatchObject({ shared: false });
    expect(verdictOf(await get(`/v1/restaurants/${bar.id}/menu`))).toBe("non_vegetarian");
    await app.close();
  });

  it("does not read or serve a menu as all vegan once someone says that the place is not", async () => {
    const { app, cache, get, post } = await testApp();
    const { CURATED_MENUS } = await import("./curated-menus.js");
    const venue = CURATED_RESTAURANTS.find((r) => r.isVegan && !CURATED_MENUS[r.id] && !CURATED_MENUS[r.id.replace(/^featured-/, "")])!;
    await cache.save(venue, menu);
    const url = `/v1/restaurants/${venue.id}/menu`;
    expect((await get(url)).id).toBe("menu-1");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await post("ana", `/v1/restaurants/${venue.id}/edit`, { isVegan: false, isVegetarian: false });
    expect((await get(url)).code).toBe("MENU_NOT_FOUND");

    const part = (disposition: string, type: string, value: string) => `--b\r\nContent-Disposition: form-data; ${disposition}\r\n${type}\r\n${value}\r\n`;
    await app.inject({
      method: "POST", url: "/v1/menus/analyses", headers: { "content-type": "multipart/form-data; boundary=b" },
      payload: `${part('name="restaurant"', "", JSON.stringify(venue))}${part('name="files"; filename="m"', "Content-Type: image/jpeg\r\n", "x")}--b--\r\n`,
    });
    expect(analyzer.analyze.mock.lastCall?.[2]?.isVegan).toBeUndefined();
    await app.close();
  });
});

describe("correcting a scanned product for everyone", () => {
  const gtin = "4006381333931";
  const url = `/v1/products/${gtin}`;
  const milk = { id: "milk", name: "Milk", matchedAlias: "milk", status: "vegetarian" as const, reason: "Milk.", substitutions: [] };
  const product: ProductResult = {
    gtin, productName: "Galetes", verdict: "vegetarian", assurance: "external", definitive: false, reason: "Contains Milk.",
    matchedIngredients: ["milk"], findings: [milk], classifierVersion: CLASSIFIER_VERSION, traces: [], revision: 1, evidence: [],
  };

  it("shows the last correction to everybody, in both directions, and keeps what the sources said", async () => {
    const { app, repo, get, post } = await testApp();
    await repo.saveProduct(product);
    expect((await post(undefined, `${url}/correction`, { verdict: "vegan" })).statusCode).toBe(401);
    const response = await post("ana", `${url}/correction`, { verdict: "vegan", rawNote: "La recepta nova no porta llet" });
    expect(response.statusCode).toBe(201);
    // No milk left pointed out under "vegan".
    expect(await get(url)).toMatchObject({ verdict: "vegan", reason: "La recepta nova no porta llet", findings: [], productName: "Galetes" });
    await post("biel", `${url}/correction`, { verdict: "non_vegetarian", rawNote: "Porta gelatina" });
    expect(await get(url)).toMatchObject({ verdict: "non_vegetarian", reason: "Porta gelatina", findings: [milk] });
    expect(await repo.getProduct(gtin)).toEqual(product);
    await app.close();
  });

  it("goes back to what the sources said when it is undone", async () => {
    const { app, repo, store, get, post } = await testApp();
    await repo.saveProduct(product);
    await post("ana", `${url}/correction`, { verdict: "vegan" });
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ["Date"] });
    store.edits = [];
    await get(url);
    vi.useRealTimers();
    const shown = await get(url);
    expect(shown.verdict).toBe("vegetarian");
    expect(shown.correction).toBeUndefined();
    await app.close();
  });

  it("is the same product with 12 or 13 digits", () => {
    const edits = new EditSnapshot([{ id: 1, productCode: "036000291452", createdAt: "", changes: { verdict: "vegan", reason: "" } }]);
    expect(edits.product("0036000291452")?.verdict).toBe("vegan");
  });

  it("never says that a correction is saved when it is not", async () => {
    const { app, store, post } = await testApp();
    expect((await post("ana", "/v1/products/4006381333932/correction", { verdict: "vegan" })).statusCode).toBe(400);
    expect((await post("ana", `${url}/correction`, { verdict: "tasty" })).statusCode).toBe(400);
    store.add = async () => { throw new Error("down"); };
    expect((await post("ana", `${url}/correction`, { verdict: "vegan" })).statusCode).toBe(503);
    await app.close();
  });

  it("counts towards the same daily limit as restaurants, and is in the account's export", async () => {
    const { app, post } = await testApp();
    await post("ana", `${url}/correction`, { verdict: "vegan" });
    for (let i = 1; i < DAILY_EDIT_LIMIT; i += 1) await post("ana", `/v1/restaurants/${curated.id}/edit`, { name: `Nom ${i}` });
    expect((await post("ana", `${url}/correction`, { verdict: "vegan" })).json().code).toBe("DAILY_LIMIT");
    const exported = (await app.inject({ url: "/v1/users/me/export", headers: as("ana") })).json();
    expect(exported.corrections[0]).toMatchObject({ productCode: gtin, changes: { verdict: "vegan" } });
    await app.close();
  });
});
