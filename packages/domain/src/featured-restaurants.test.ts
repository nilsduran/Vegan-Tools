import { describe, expect, it } from "vitest";
import { FEATURED_RESTAURANTS } from "./featured-restaurants.js";
import { restaurantCandidateSchema } from "./schemas.js";

describe("Featured / Curated Top Picks Quality & Ethics Guarantee", () => {
  it("contains at least 15 verified restaurants across cities", () => {
    expect(FEATURED_RESTAURANTS.length).toBeGreaterThanOrEqual(15);
  });

  it("strictly enforces 100% vegan compliance (isVegan === true)", () => {
    for (const restaurant of FEATURED_RESTAURANTS) {
      expect(restaurant.isVegan, `${restaurant.name} must be strictly 100% vegan`).toBe(true);
    }
  });

  it("never shows a photo that was rejected for showing meat, fish or eggs, or nothing to do with food", () => {
    // Stock photos reviewed by eye on 22-12-2026; see docs/decisions.md.
    const rejected = [
      "1569718212165", "1550547660", "1546069901", "1579871494447", "1551183053", "1527515637462", "1586190848861",
      "1568901346375", "1565299624946", "1504674900247", "1541544741938", "1534080564583", "1560008511", "1559847844",
      "1552611052",
    ];
    for (const { name, imageUrl } of FEATURED_RESTAURANTS) {
      expect(rejected.some((id) => imageUrl?.includes(`photo-${id}`)), `${name}: ${imageUrl}`).toBe(false);
    }
  });

  // Known repeats, per city, as of 30-12-2026 (#45). The list may only shrink: a new repeat fails the test.
  const KNOWN_REPEATED_PHOTO_IDS = new Set([
    "velada-bcn", "laperraverde-bcn", "bubita-bcn", "morgentau-bcn", "vegancorner-bcn",
    "cph-thunbergs", "cph-sloppy-jos", "cph-pontes", "cph-bistro-verde", "cph-one-bowl", "cph-pow", "cph-coccoline",
    "cph-vital-foods", "cph-la-chica-mala", "la-montys", "la-doomies",
    "par-charlotte", "par-jah-jah", "par-land-monkeys", "par-vg-patisserie", "par-faubourg-daimant", "par-sol-semilla",
    "tok-saido", "tok-ts-tantan", "tok-uzu-ramen", "tok-ain-soph", "tok-ain-soph-journey",
  ]);

  it("does not repeat a photo within a city (known repeats may only go down)", () => {
    const byCity = new Map<string, Map<string, string[]>>();
    for (const restaurant of FEATURED_RESTAURANTS) {
      if (!restaurant.imageUrl) continue;
      const city = restaurant.address.split(",").pop()?.trim() ?? "";
      const photos = byCity.get(city) ?? new Map<string, string[]>();
      photos.set(restaurant.imageUrl, [...(photos.get(restaurant.imageUrl) ?? []), restaurant.id]);
      byCity.set(city, photos);
    }
    const repeated = [...byCity.values()].flatMap((photos) => [...photos.values()].filter((ids) => ids.length > 1).flat());
    expect(repeated.filter((id) => !KNOWN_REPEATED_PHOTO_IDS.has(id))).toEqual([]);
  });

  it("gives every featured place a photo", () => {
    const featured = FEATURED_RESTAURANTS.filter((r) => r.isFeatured);
    expect(featured.length).toBeGreaterThanOrEqual(10);
    expect(featured.filter((r) => !r.imageUrl).map((r) => r.name)).toEqual([]);
  });

  it("has unique IDs for all featured venues", () => {
    const ids = FEATURED_RESTAURANTS.map((r) => r.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it("passes restaurantCandidateSchema validation for every entry", () => {
    for (const restaurant of FEATURED_RESTAURANTS) {
      const parsed = restaurantCandidateSchema.safeParse(restaurant);
      expect(parsed.success, `Schema validation failed for ${restaurant.name}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
    }
  });
});
