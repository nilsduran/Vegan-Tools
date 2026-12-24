import { getRestaurantDiet, type RestaurantCandidate } from "@vegan-tools/domain";
import { describe, expect, it } from "vitest";
import { deduplicateRestaurants } from "./routes/restaurants.js";

const place = (fields: Partial<RestaurantCandidate>): RestaurantCandidate => ({
  id: "geoapify-1", name: "Hummus", address: "", latitude: 41.4, longitude: 2.1,
  mapUrl: "https://openstreetmap.org", provider: "geoapify", tags: ["restaurant"], ...fields,
});
const vegan = place({
  id: "osm-N-2", name: "Hummus Vegan", provider: "openstreetmap", latitude: 41.4001, cuisine: "vegan",
  tags: ["vegan", "vegetarian", "cafe_bakery"], isVegan: true, isVegetarian: true, openingHours: "24/7",
});

describe("deduplicateRestaurants", () => {
  it("does not make a place vegan because of a neighbour with a longer name", () => {
    const [shown, ...rest] = deduplicateRestaurants([place({}), vegan]);
    expect(rest).toEqual([]);
    expect(getRestaurantDiet(shown!)).toBeUndefined();
    expect(shown).toMatchObject({ name: "Hummus", tags: ["restaurant", "cafe_bakery"], openingHours: "24/7" });
    expect(shown!.cuisine).toBeUndefined();
    const vegetarian = { ...vegan, name: "Hummus Vegetarià", isVegan: undefined, cuisine: "vegetarian", tags: ["diet:vegetarian=only"] };
    expect(getRestaurantDiet(deduplicateRestaurants([place({}), vegetarian])[0]!)).toBeUndefined();
  });

  it("does not take names in another alphabet for the same one", () => {
    const [shown] = deduplicateRestaurants([place({ name: "寿司 Bar" }), { ...vegan, name: "野菜 Bar" }]);
    expect(getRestaurantDiet(shown!)).toBeUndefined();
  });

  it("keeps what each record says of itself", () => {
    const merged = deduplicateRestaurants([vegan, place({})]);
    expect(merged.map(({ name }) => name)).toEqual(["Hummus Vegan"]);
    expect(getRestaurantDiet(merged[0]!)).toBe("all_vegan");
    const curated = deduplicateRestaurants([place({}), { ...vegan, provider: "curated" }]);
    expect(curated.map(({ name }) => name)).toEqual(["Hummus Vegan"]);
    expect(getRestaurantDiet(curated[0]!)).toBe("all_vegan");
  });

  it("joins what two providers know of the same place", () => {
    const merged = deduplicateRestaurants([place({ name: "Hummus vegán" }), vegan]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: "geoapify-1", isVegan: true, isVegetarian: true, cuisine: "vegan" });
    const sameRecord = deduplicateRestaurants([place({}), { ...vegan, id: "geoapify-1" }]);
    expect(sameRecord).toMatchObject([{ name: "Hummus", isVegan: true }]);
  });
});
