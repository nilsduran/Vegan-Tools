import { CATALOGUE_RESTAURANTS } from "@vegan-tools/domain";
import { describe, expect, it } from "vitest";
import { curatedWebsiteDiet, KnownRestaurants } from "./known-restaurants.js";
import { findCuratedVenue, trustedRestaurantDiet } from "./curated-restaurants.js";

describe("places that are not 100 % vegan (issue 45)", () => {
  it("never lends a vegan or vegetarian diet to their menus", () => {
    for (const place of CATALOGUE_RESTAURANTS) {
      expect(trustedRestaurantDiet(place), place.name).toEqual({});
      expect(findCuratedVenue(place.name, place), place.name).toBeUndefined();
      if (place.websiteUrl) expect(curatedWebsiteDiet(place.websiteUrl), place.name).toEqual({});
    }
  });

  it("are known to the server", () => {
    expect(new KnownRestaurants().findByWebsite("https://teresacarles.com")).toBe("cat-bcn-teresa-carles");
  });
});
