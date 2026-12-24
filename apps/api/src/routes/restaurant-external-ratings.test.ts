import { describe, expect, it } from "vitest";
import { EditSnapshot } from "../community-edits.js";
import { presentRestaurants } from "./restaurants.js";

const attachExternalRatings = (payload: unknown) => presentRestaurants(payload, new EditSnapshot([]));

const botanic = { id: "osm-n-1", name: "Botànic", latitude: 41.3934, longitude: 2.1627 };
const elsewhere = { id: "osm-n-2", name: "Botànic", latitude: 55.6761, longitude: 12.5683 };

describe("attachExternalRatings", () => {
  it("rates a restaurant, a list and the results of a search", () => {
    const single = attachExternalRatings(botanic) as { externalRating?: { sources: Array<{ source: string }> } };
    expect(single.externalRating?.sources[0]?.source).toBe("bveg");

    const list = attachExternalRatings([botanic, elsewhere]) as Array<{ externalRating?: unknown }>;
    expect(list[0]?.externalRating).toBeDefined();
    expect(list[1]?.externalRating).toBeUndefined();

    const search = attachExternalRatings({ results: [botanic], total: 1 }) as {
      results: Array<{ rating?: number }>;
      total: number;
    };
    expect(search.results[0]?.rating).toBeGreaterThanOrEqual(4);
    expect(search.total).toBe(1);
  });

  it("leaves other payloads alone", () => {
    const reviews = { reviews: [], stats: { averageLeaves: 0, totalReviews: 0 } };
    expect(attachExternalRatings(reviews)).toBe(reviews);
    expect(attachExternalRatings(null)).toBeNull();
  });
});
