import { describe, expect, it } from "vitest";
import { FEATURED_RESTAURANTS } from "./featured-restaurants.js";
import { getRestaurantDiet } from "./restaurant-diet.js";
import type { RestaurantCandidate } from "./schemas.js";

const place = (fields: Partial<RestaurantCandidate>): RestaurantCandidate => ({
  id: "node-1", name: "Bar Manolo", address: "", latitude: 41.4, longitude: 2.1,
  mapUrl: "https://openstreetmap.org", provider: "openstreetmap", tags: ["restaurant"], ...fields,
});

describe("getRestaurantDiet", () => {
  it("never says a place is all vegan because of its name", () => {
    for (const name of ["Vegan Manolo", "El Racó Vegà", "Restaurante Vegano", "La Vegana", "Plant-Based Burgers", "Plant Based Bar", "100% Vegetal"]) {
      expect(getRestaurantDiet(place({ name })), name).toBe("vegan_options");
    }
  });

  it("says vegetarian of a vegetarian place with 'vegan' in its name", () => {
    const name = "Restaurante Vegetariano y Vegano";
    expect(getRestaurantDiet(place({ name, isVegetarian: true, tags: ["vegetarian"] }))).toBe("vegetarian");
    expect(getRestaurantDiet(place({ name: "Vegan Manolo", tags: ["diet:vegetarian=only"] }))).toBe("vegetarian");
    expect(getRestaurantDiet(place({ name }))).toBe("vegetarian");
  });

  it("says all vegan when the API does, whatever the name", () => {
    for (const name of ["Bar Manolo", "Restaurante Vegetariano y Vegano"]) {
      expect(getRestaurantDiet(place({ name, isVegan: true, isVegetarian: true }))).toBe("all_vegan");
    }
  });

  it("never says all vegan from OpenStreetMap's tags alone", () => {
    for (const claim of [{ tags: ["vegan"] }, { tags: ["diet:vegan=only"] }, { cuisine: "vegan" }]) {
      expect(getRestaurantDiet(place(claim))).toBe("vegan_options");
    }
  });

  it("lets an explicit false win over the name", () => {
    expect(getRestaurantDiet(place({ name: "Vegan Manolo", isVegan: false }))).toBeUndefined();
    expect(getRestaurantDiet(place({ name: "Vegan Manolo", isVegan: false, tags: ["vegan_options"] }))).toBe("vegan_options");
    expect(getRestaurantDiet(place({ name: "Vegetarià Manolo", isVegetarian: false }))).toBeUndefined();
  });

  it("does not need the name for any curated place", () => {
    for (const venue of FEATURED_RESTAURANTS) {
      expect(getRestaurantDiet({ ...venue, name: "" }), venue.name).toBe("all_vegan");
    }
  });
});
