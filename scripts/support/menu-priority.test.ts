import { describe, expect, it } from "vitest";
import { dropDuplicates, inSantGervasi, looksClosed, namesMatch, onePerBrand, rankPlaces, type OsmPlace, type Priorities } from "./menu-priority.ts";

const place = (name: string, tags: Record<string, string> = {}, latitude = 41.38, longitude = 2.17): OsmPlace => ({
  id: `osm-N-${name}`,
  name,
  latitude,
  longitude,
  tags,
});

const priorities: Priorities = {
  lists: { a: ["Pötstot", "Cat Bar"], b: ["Cat Bar"] },
  manual: ["Casa Meva"],
  closed: ["Rasoterra"],
};
const now = new Date("2026-11-28");

describe("namesMatch", () => {
  it("ignores accents, case, punctuation and '&'", () => {
    expect(namesMatch("Pötstot", "POTSTOT")).toBe(true);
    expect(namesMatch("Roots & Rolls", "Roots and Rolls")).toBe(true);
    expect(namesMatch("Cat Bar", "CatBar")).toBe(true);
  });
  it("matches a longer branch name but not short fragments", () => {
    expect(namesMatch("Gallo Santo", "Gallo Santo Marina Veg Mex")).toBe(true);
    expect(namesMatch("Bar", "Bar Pepe")).toBe(false);
  });
});

describe("looksClosed", () => {
  it("catches lifecycle prefixes and 'off' hours", () => {
    expect(looksClosed(place("A", { "disused:amenity": "restaurant" }))).toBe(true);
    expect(looksClosed(place("A", { opening_hours: "off" }))).toBe(true);
    expect(looksClosed(place("A", { opening_hours: "Mo-Su 09:00-20:00" }))).toBe(false);
  });
});

describe("inSantGervasi", () => {
  it("trusts the postcode over the box", () => {
    expect(inSantGervasi(place("A", { "addr:postcode": "08021" }, 41.38, 2.17))).toBe(true);
    expect(inSantGervasi(place("A", { "addr:postcode": "08002" }, 41.4, 2.13))).toBe(false);
  });
  it("falls back to the box without address data", () => {
    expect(inSantGervasi(place("A", {}, 41.4, 2.13))).toBe(true);
    expect(inSantGervasi(place("A", {}, 41.375, 2.18))).toBe(false);
  });
});

describe("dropDuplicates", () => {
  it("merges the same name close by, keeps two branches far apart", () => {
    const ranked = rankPlaces(
      [place("Pötstot", { "diet:vegan": "only" }, 41.38, 2.17), place("POTSTOT", {}, 41.3801, 2.1701), place("Pötstot", {}, 41.41, 2.13)],
      priorities,
      now,
    );
    expect(dropDuplicates(ranked).map((item) => item.place.latitude)).toEqual([41.38, 41.41]);
  });
});

describe("onePerBrand", () => {
  const kept = (...places: OsmPlace[]) => onePerBrand(rankPlaces(places, priorities, now)).map((item) => item.place.latitude);

  it("keeps one place for each menu, and the ones with a page of their own", () => {
    expect(kept(
      place("Verd", { website: "https://verd.example" }, 41.38),
      place("Verd", { website: "https://www.verd.example/" }, 41.39),
      place("Verd", { website: "https://verd.example/born" }, 41.4),
    )).toEqual([41.38, 41.4]);
  });

  it("prefers the place of a brand that has a website, whatever its rank", () => {
    const brand = { "brand:wikidata": "Q1" };
    expect(kept(
      place("Verd", { ...brand, "diet:vegan": "only" }, 41.38),
      place("Verd", { ...brand, website: "https://verd.example" }, 41.39),
    )).toEqual([41.39]);
    // Without a brand or a website, nothing says that they are the same.
    expect(kept(place("Verd", {}, 41.38), place("Verd", {}, 41.39))).toEqual([41.38, 41.39]);
  });
});

describe("rankPlaces", () => {
  it("puts 100% vegan places named by several lists first", () => {
    const ranked = rankPlaces(
      [place("Un bar qualsevol"), place("Cat Bar", { "diet:vegan": "only", website: "https://x.cat" }), place("Pötstot", { "diet:vegan": "yes" })],
      priorities,
      now,
    );
    expect(ranked.map((item) => item.place.name)).toEqual(["Cat Bar", "Pötstot", "Un bar qualsevol"]);
    expect(ranked[0]!.reasons.join(" ")).toContain("2 llistes");
  });

  it("excludes closed places instead of ranking them", () => {
    const ranked = rankPlaces(
      [place("Rasoterra", { "diet:vegan": "only" }), place("Burger King", { "brand:wikidata": "Q177054" }), place("Casa Meva")],
      priorities,
      now,
    );
    const byName = Object.fromEntries(ranked.map((item) => [item.place.name, item.excluded]));
    expect(byName).toEqual({ Rasoterra: "closed", "Burger King": undefined, "Casa Meva": undefined });
  });

  it("only orders: a recent check and the manual list add points, Sant Gervasi too", () => {
    const [first] = rankPlaces(
      [place("Casa Meva", { check_date: "2026-03-01", "addr:postcode": "08021" }), place("Altre", { "diet:vegan": "limited" })],
      priorities,
      now,
    );
    expect(first!.place.name).toBe("Casa Meva");
    expect(first!.inSantGervasi).toBe(true);
  });
});
