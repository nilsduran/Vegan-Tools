import { getRestaurantDiet, type RestaurantCandidate } from "@vegan-tools/domain";
import { describe, expect, it } from "vitest";
import { deduplicateRestaurants } from "./routes/restaurants.js";

const place = (fields: Partial<RestaurantCandidate>): RestaurantCandidate => ({
  id: "geoapify-1", name: "Hummus", address: "", latitude: 41.4, longitude: 2.1,
  mapUrl: "https://openstreetmap.org", provider: "geoapify", tags: ["restaurant"], ...fields,
});
const vegan = place({
  id: "osm-N-2", name: "Hummus Vegan", provider: "openstreetmap", latitude: 41.4001, cuisine: "vegan",
  tags: ["vegan", "vegetarian", "cafe_bakery"], isVegan: true, isVegetarian: true, websiteUrl: "https://vegan.example",
});

describe("deduplicateRestaurants", () => {
  it("does not make a place vegan because of a neighbour with a longer name", () => {
    // Not its website either: the menu there is another place's.
    expect(deduplicateRestaurants([place({}), vegan])).toEqual([place({})]);
    expect(getRestaurantDiet(place({}))).toBeUndefined();
  });

  it("keeps the 'no' of a place whose neighbour says nothing", () => {
    const [shown] = deduplicateRestaurants([place({ name: "Hummus Vegetarian", isVegetarian: false }), place({ id: "geoapify-2" })]);
    expect(getRestaurantDiet(shown!)).toBeUndefined();
  });

  it("does not take names in another alphabet for the same one", () => {
    const [shown] = deduplicateRestaurants([place({ name: "寿司 Bar" }), { ...vegan, name: "野菜 Bar" }]);
    expect(getRestaurantDiet(shown!)).toBeUndefined();
  });

  it("shows places whose name is only in another alphabet", () => {
    const names = (...list: string[]) => deduplicateRestaurants(list.map((name, i) => place({ id: `node-${i}`, name }))).map(({ name }) => name);
    expect(names("寿司", "野菜", "Кафе", "مطعم", "🌱", "🍔")).toEqual(["寿司", "野菜", "Кафе", "مطعم", "🌱", "🍔"]);
    expect(names("茶禅華", "茶禅華")).toEqual(["茶禅華"]);
    expect(names("ブラウンライス", "ブラウンライス Brown Rice")).toEqual(["ブラウンライス"]);
    // In Japanese, "が" and "か" are different letters.
    expect(names("かき", "がき")).toEqual(["かき", "がき"]);
    // In Thai and Hindi, the vowels are marks on the letters.
    expect(names("ครัวดี", "ครัวดู", "काली", "कोला")).toEqual(["ครัวดี", "ครัวดู", "काली", "कोला"]);
    expect(names("☕️", "❤️")).toEqual(["☕️", "❤️"]);
    expect(names("Bar", " ")).toEqual(["Bar"]);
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
    for (const name of ["Hummus vegán", "HummusVegan", "Hummus-Vegan!"]) {
      const merged = deduplicateRestaurants([place({ name }), vegan]);
      expect(merged).toMatchObject([{ id: "geoapify-1", isVegan: true, isVegetarian: true, cuisine: "vegan", websiteUrl: vegan.websiteUrl }]);
    }
    const sameRecord = deduplicateRestaurants([place({}), { ...vegan, id: "geoapify-1" }]);
    expect(sameRecord).toMatchObject([{ name: "Hummus", isVegan: true }]);
  });
});
