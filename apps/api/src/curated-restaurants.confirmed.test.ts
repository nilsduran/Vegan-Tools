import { describe, expect, it } from "vitest";
import { trustedRestaurantDiet } from "./curated-restaurants.js";

describe("places confirmed as 100% vegan outside the catalog", () => {
  const catbar = { id: "osm-N-1", name: "CatBar", latitude: 41.3809949, longitude: 2.1809483 };

  it("reads their menus as vegan, unless someone says that they are not", () => {
    expect(trustedRestaurantDiet(catbar).isVegan).toBe(true);
    expect(trustedRestaurantDiet(catbar, (venue) => ({ ...venue, isVegan: false })).isVegan).toBeUndefined();
  });

  it("confirms one branch and not the other one of the same name", () => {
    expect(trustedRestaurantDiet({ id: "osm-N-2", name: "Veggie Garden", latitude: 41.3867786, longitude: 2.1652521 }).isVegan).toBe(true);
    expect(trustedRestaurantDiet({ id: "osm-N-3", name: "Veggie Garden", latitude: 41.3822767, longitude: 2.1680336 })).toEqual({});
  });

  it("needs the same name in the same place", () => {
    expect(trustedRestaurantDiet({ ...catbar, latitude: 41.5 })).toEqual({});
    expect(trustedRestaurantDiet({ ...catbar, name: "Restaurant Miquetes Màgiques" })).toEqual({});
  });
});
