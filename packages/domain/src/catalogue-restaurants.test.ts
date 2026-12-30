import { describe, expect, it } from "vitest";
import { CATALOGUE_RESTAURANTS, FEATURED_RESTAURANTS } from "./featured-restaurants.js";
import { restaurantCandidateSchema } from "./schemas.js";

describe("catalogue of places that are not 100 % vegan (issue 45)", () => {
  it("never calls one of them vegan or features it", () => {
    for (const place of CATALOGUE_RESTAURANTS) {
      expect(restaurantCandidateSchema.safeParse(place).success, place.name).toBe(true);
      expect(place.isVegan, place.name).toBe(false);
      expect(place.isFeatured, place.name).toBe(false);
      expect(place.tags, place.name).not.toContain("vegan");
    }
  });

  it("is kept out of the 100 % vegan list", () => {
    const vegan = new Set(FEATURED_RESTAURANTS.flatMap((place) => [place.id, `${place.name}|${place.latitude.toFixed(3)}`]));
    for (const place of CATALOGUE_RESTAURANTS) {
      expect(vegan.has(place.id), place.name).toBe(false);
      expect(vegan.has(`${place.name}|${place.latitude.toFixed(3)}`), place.name).toBe(false);
    }
    expect(new Set(CATALOGUE_RESTAURANTS.map((place) => place.id)).size).toBe(CATALOGUE_RESTAURANTS.length);
  });
});
