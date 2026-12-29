import { describe, expect, it } from "vitest";
import { findCuratedVenue, trustedRestaurantDiet } from "./curated-restaurants.js";
import { curatedWebsiteDiet } from "./known-restaurants.js";
import { inferTagsAndVegan } from "./routes/restaurants.js";

// Blu Bar is a curated 100 % vegan venue in Barcelona (41.3994, 2.2041).
const BLU_BAR = { latitude: 41.3994, longitude: 2.2041 };
const FAR_AWAY = { latitude: 41.9794, longitude: 2.8214 }; // Girona

describe("inferTagsAndVegan: no false 100 % vegan", () => {
  it("does not inherit a curated venue from a name that merely contains or is contained in it", () => {
    expect(inferTagsAndVegan({ name: "Bar", ...BLU_BAR }).isVegan).toBeFalsy();
    expect(inferTagsAndVegan({ name: "Park Café", ...BLU_BAR }).isVegan).toBeFalsy();
    expect(inferTagsAndVegan({ name: "Kafeteria Sol", ...BLU_BAR }).isVegan).toBeFalsy();
    expect(inferTagsAndVegan({ name: "Market", ...BLU_BAR }).isVegan).toBeFalsy();
  });

  it("inherits a curated venue with the same name at the same place", () => {
    expect(inferTagsAndVegan({ name: "blu bar", ...BLU_BAR }).isVegan).toBe(true);
    expect(findCuratedVenue("Blu-Bar", { latitude: 41.3996, longitude: 2.2043 })?.name).toBe("Blu Bar");
  });

  it("knows a curated venue when the record adds the city to its name, and nothing else", () => {
    const here = { latitude: 41.3887124, longitude: 2.1587 };
    expect(findCuratedVenue("Mad Mad Vegan - Barcelona", here)?.id).toBe("madmadvegan-bcn");
    expect(findCuratedVenue("Mad Mad Vegan - Grill", here)).toBeUndefined();
    expect(findCuratedVenue("Mad Mad Vegan - Barcelona", FAR_AWAY)).toBeUndefined();
  });

  it("does not inherit a curated venue with the same name in another town, or without coordinates", () => {
    expect(inferTagsAndVegan({ name: "Blu Bar", ...FAR_AWAY }).isVegan).toBeFalsy();
    expect(inferTagsAndVegan({ name: "Blu Bar" }).isVegan).toBeFalsy();
  });

  it("reads OpenStreetMap's vegan claims as vegan options, never as 100 % vegan", () => {
    for (const claim of [{ vegan: "yes" }, { vegan: "only" }, { cuisine: "vegan" }, { cuisine: "pizza;vegan" }]) {
      const result = inferTagsAndVegan({ name: "Bar Pepe", ...claim });
      expect(result.isVegan).toBeFalsy();
      expect(result.tags).toContain("vegan_options");
    }
  });

  it("does not make a place vegetarian from diet:vegetarian=yes (it only has vegetarian options)", () => {
    expect(inferTagsAndVegan({ name: "X", vegetarian: "yes" }).isVegetarian).toBeFalsy();
    expect(inferTagsAndVegan({ name: "X", vegetarian: "only" }).isVegetarian).toBe(true);
  });
});

describe("trustedRestaurantDiet: a client cannot claim a 100 % vegan context", () => {
  it("ignores isVegan sent for a place that is not in the curated catalog", () => {
    expect(
      trustedRestaurantDiet({ id: "osm-N-1", name: "Bar Pepe", latitude: 41.39, longitude: 2.17 }),
    ).toEqual({});
  });

  it("keeps the vegan context for a curated venue, by id or by name and place", () => {
    expect(trustedRestaurantDiet({ id: "osm-N-2", name: "Blu Bar", ...BLU_BAR }).isVegan).toBe(true);
    for (const id of ["blubar-bcn", "featured-blubar-bcn", "featured-tgn-el-vergel", "tgn-el-vergel"]) {
      expect(trustedRestaurantDiet({ id, name: "Un altre nom", ...FAR_AWAY }).isVegan, id).toBe(true);
    }
  });

  it("trusts a place confirmed one by one, until someone says that it is not vegan", () => {
    const mildreds = { id: "node-1290648033", name: "Mildreds", latitude: 51.4941067, longitude: -0.1422977 };
    expect(trustedRestaurantDiet(mildreds)).toEqual({ isVegan: true, isVegetarian: true });
    expect(trustedRestaurantDiet(mildreds, (venue) => ({ ...venue, isVegan: false })).isVegan).toBeUndefined();
  });
});

describe("curatedWebsiteDiet: whose website a pasted link is", () => {
  it("recognises the own domain of a curated vegan venue, on any page", () => {
    expect(curatedWebsiteDiet("https://www.madmadvegan.com")).toEqual({ isVegan: true });
    expect(curatedWebsiteDiet("https://madmadvegan.com/carta.pdf")).toEqual({ isVegan: true });
    // Listed as vrutal.es/ca, its home page in Catalan.
    expect(curatedWebsiteDiet("https://vrutal.es/es/menu")).toEqual({ isVegan: true });
  });

  it("says nothing about other websites, look-alike domains, markets and social networks", () => {
    for (const url of [
      "https://example.com/",
      "https://madmadvegan.com.example.com/",
      "https://not-madmadvegan.com/",
      // Souls is a curated stall inside a food market that also sells meat.
      "https://torvehallernekbh.dk/stade/another-stall",
      // The website of a restaurant group, where only one of them is curated.
      "https://ts-restaurant.jp/another",
      "https://www.instagram.com/some.restaurant/",
      "not a url",
    ]) expect(curatedWebsiteDiet(url), url).toEqual({});
  });
});
