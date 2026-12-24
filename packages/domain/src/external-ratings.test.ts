import { describe, expect, it } from "vitest";
import {
  EXTERNAL_RATING_PRIOR_WEIGHT,
  blendRatings,
  externalRatingWeight,
  isProvisionalRating,
  mangroveToStars,
  mergeExternalRatings,
  rescaleBvegAverage,
  venueNamesMatch,
} from "./external-ratings.js";
import { findExternalRating } from "./external-rating-sources.js";
import type { ExternalRatingSource } from "./schemas.js";
import {
  FEATURED_RESTAURANTS,
  FEATURED_RESTAURANTS_BARCELONA,
  FEATURED_RESTAURANTS_COPENHAGEN,
} from "./featured-restaurants.js";
import { isPermanentlyClosedVenue } from "./closed-venues.js";
import bveg from "./data/external-ratings/bveg-barcelona.json" with { type: "json" };

describe("rescaleBvegAverage", () => {
  it("spreads the compressed 4.45–5.0 range over 4.0–5.0 and clamps outside it", () => {
    expect(rescaleBvegAverage(5)).toBe(5);
    expect(rescaleBvegAverage(4.45)).toBe(4);
    expect(rescaleBvegAverage(4.725)).toBe(4.5);
    expect(rescaleBvegAverage(3.9)).toBe(4);
    expect(rescaleBvegAverage(5.2)).toBe(5);
  });
});

describe("venueNamesMatch", () => {
  it.each([
    ["Pötstot", "Potstotbcn"],
    ["Debby's", "Debbys"],
    ["Alive - Cafe and Vegetarian Restaurant", "Alive"],
    ["Mad Mad Vegan - Barcelona", "Mad Mad Vegan Barcelona"],
    ["Macrobiotic-Zen", "Restaurant Macrobiòtic Zen"],
    ["Good Shit, Vegan Kebabs", "Good Shit"],
  ])("matches %s and %s", (a, b) => {
    expect(venueNamesMatch(a, b)).toBe(true);
  });

  it.each([
    ["Cactus Bar", "Cat Bar"],
    ["Dunne's Irish Bar & Restaurant", "Cat Bar"],
    ["Vital", "Vrutal"],
    ["Blue Bar Beach", "Blu Bar"],
    ["Restaurant", "Restaurant Macrobiòtic Zen"],
  ])("does not match %s and %s", (a, b) => {
    expect(venueNamesMatch(a, b)).toBe(false);
  });
});

describe("findExternalRating", () => {
  it("finds the rating of a nearby venue with a matching name", () => {
    const rating = findExternalRating({ name: "botànic", latitude: 41.40327, longitude: 2.15911 });
    expect(rating?.sources[0]?.source).toBe("bveg");
    expect(rating?.votes).toBeGreaterThan(0);
    expect(rating?.rating).toBeGreaterThanOrEqual(4);
  });

  it("applies to another branch with the same name in the same city", () => {
    expect(findExternalRating({ name: "Vrutal", latitude: 41.38569, longitude: 2.16102 })?.sources[0]?.source).toBe("bveg");
    expect(findExternalRating({ name: "Vrutal Burgers", latitude: 41.38569, longitude: 2.16102 })).toBeUndefined();
  });

  it("ignores a matching name far away and a different name nearby", () => {
    expect(findExternalRating({ name: "Botànic", latitude: 48.8566, longitude: 2.3522 })).toBeUndefined();
    expect(findExternalRating({ name: "Bar Pepe", latitude: 41.40327, longitude: 2.15911 })).toBeUndefined();
  });

  it("covers every curated Barcelona venue and none outside Barcelona", () => {
    const missing = FEATURED_RESTAURANTS_BARCELONA.filter((r) => !findExternalRating(r)).map((r) => r.name);
    expect(missing).toEqual([]);
    const bvegInCopenhagen = FEATURED_RESTAURANTS_COPENHAGEN.some((r) =>
      findExternalRating(r)?.sources.some((source) => source.source === "bveg"),
    );
    expect(bvegInCopenhagen).toBe(false);
  });

  it("has the curated venues' ratings up to date (npm run ratings:curated)", () => {
    for (const venue of FEATURED_RESTAURANTS) {
      const { externalRating, rating, ...raw } = venue;
      expect(externalRating, venue.name).toEqual(findExternalRating(raw));
      if (externalRating) expect(rating).toBe(externalRating.rating);
    }
  });

  it("only holds venues that are open", () => {
    for (const venue of bveg.venues) {
      expect(isPermanentlyClosedVenue(venue), venue.name).toBe(false);
    }
  });
});

describe("blendRatings", () => {
  it("uses the external rating alone until there are own reviews", () => {
    expect(blendRatings(4.5, 0, 0)).toBe(4.5);
  });

  it("counts the external rating as EXTERNAL_RATING_PRIOR_WEIGHT reviews", () => {
    expect(EXTERNAL_RATING_PRIOR_WEIGHT).toBe(5);
    expect(blendRatings(5, 3, 5)).toBe(4);
    expect(blendRatings(5, 3, 20)).toBeCloseTo(3.4);
  });

  it("falls back to own reviews when there is no external rating", () => {
    expect(blendRatings(undefined, 3.5, 2)).toBe(3.5);
    expect(blendRatings(undefined, 0, 0)).toBeUndefined();
  });

  it("stays provisional while own reviews weigh less than the external rating", () => {
    expect(isProvisionalRating(4)).toBe(true);
    expect(isProvisionalRating(5)).toBe(false);
  });
});

describe("closed venues near their old address", () => {
  it("blocks a common closed name only near where it was", () => {
    expect(isPermanentlyClosedVenue({ name: "Tulsi", latitude: 41.382011, longitude: 2.168789 })).toBe(true);
    expect(isPermanentlyClosedVenue({ name: "Tulsi", latitude: 51.5074, longitude: -0.1278 })).toBe(false);
  });

  it("blocks a closed branch of a chain and keeps the ones that are still open", () => {
    expect(isPermanentlyClosedVenue({ name: "Jajaja Mexicana", latitude: 40.7142, longitude: -73.9904 })).toBe(true);
    expect(isPermanentlyClosedVenue({ name: "Jajaja Mexicana", latitude: 40.720127, longitude: -73.961577 })).toBe(false);
    expect(isPermanentlyClosedVenue({ name: "Frea Bakery", latitude: 52.53027, longitude: 13.39201 })).toBe(false);
  });

  it("keeps every curated venue open", () => {
    for (const venue of FEATURED_RESTAURANTS) {
      expect(isPermanentlyClosedVenue(venue), venue.name).toBe(false);
    }
  });
});

describe("mangroveToStars", () => {
  it("maps 0–100 to 1–5 stars", () => {
    expect(mangroveToStars(0)).toBe(1);
    expect(mangroveToStars(75)).toBe(4);
    expect(mangroveToStars(100)).toBe(5);
    expect(mangroveToStars(140)).toBe(5);
  });
});

describe("merging sources", () => {
  const source = (name: string, rating: number, votes?: number): ExternalRatingSource => ({
    source: name,
    sourceName: name,
    sourceUrl: "https://example.com",
    rating,
    rawAverage: rating,
    ...(votes === undefined ? {} : { votes }),
    capturedAt: "2026-12-12",
  });

  it("weights each source by its votes", () => {
    const merged = mergeExternalRatings([source("a", 5, 3), source("b", 3, 1)]);
    expect(merged?.rating).toBe(4.5);
    expect(merged?.votes).toBe(4);
    expect(merged?.weight).toBe(4);
    expect(merged?.sources).toHaveLength(2);
    expect(mergeExternalRatings([])).toBeUndefined();
  });

  it("finds Mangrove reviews of vegan venues outside Barcelona", () => {
    const kaf = findExternalRating({ name: "Kaf", latitude: 55.690757, longitude: 12.557929 });
    const mangrove = kaf?.sources.find((s) => s.source === "mangrove");
    expect(mangrove?.licenseUrl).toContain("creativecommons.org");
  });

  it("merges BVEG and Spinach Guide when both rate the same venue", () => {
    const vrutal = findExternalRating({ name: "Vrutal", latitude: 41.38569, longitude: 2.16102 });
    expect(vrutal?.sources.map((s) => s.source).sort()).toEqual(["bveg", "spinach"]);
    expect(vrutal?.sources.find((s) => s.source === "spinach")?.sourceUrl).toContain("spinach.guide/venues/");
  });

  it("finds Spinach Guide scores far from Barcelona", () => {
    const saido = findExternalRating({ name: "Saido (菜道)", latitude: 35.6083, longitude: 139.6675 });
    expect(saido?.sources.map((s) => s.source)).toEqual(["spinach"]);
  });

  it("finds PlantsPack ratings, weighted by their few votes", () => {
    const mallow = findExternalRating({ name: "Mallow", latitude: 51.50624, longitude: -0.09038 });
    expect(mallow?.sources.map((s) => s.source)).toEqual(["plantspack"]);
    expect(mallow?.sources[0]?.sourceUrl).toContain("plantspack.com/place/");
    expect(externalRatingWeight(mallow)).toBe(1);
  });

  it("caps each source and the merge at the prior weight, and gives score-only sources the maximum", () => {
    const merged = mergeExternalRatings([source("bveg", 4.8, 300), source("spinach", 4.2), source("mangrove", 1, 1)]);
    // Weights 5, 5 and 1.
    expect(merged?.rating).toBeCloseTo((4.8 * 5 + 4.2 * 5 + 1) / 11, 2);
    expect(merged?.weight).toBe(EXTERNAL_RATING_PRIOR_WEIGHT);
    expect(merged?.votes).toBe(301);
    expect(externalRatingWeight(mergeExternalRatings([source("mangrove", 5, 1)]))).toBe(1);
    expect(externalRatingWeight(undefined)).toBe(0);
  });
});
