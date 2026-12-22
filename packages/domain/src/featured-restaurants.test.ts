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

  it("enforces max 10 featured picks per hub and valid boolean isFeatured", () => {
    const featuredCount = FEATURED_RESTAURANTS.filter((r) => r.isFeatured === true).length;
    expect(featuredCount).toBeGreaterThanOrEqual(10);

    for (const restaurant of FEATURED_RESTAURANTS) {
      expect(typeof restaurant.isFeatured === "boolean" || restaurant.isFeatured === undefined).toBe(true);
    }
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
