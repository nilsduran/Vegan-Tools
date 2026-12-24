import { describe, expect, it } from "vitest";
import { inferTagsAndVegan } from "./routes/restaurants.js";

const base = { name: "Local de prova X", osm_key: "amenity", osm_value: "restaurant" };

describe("inferTagsAndVegan: only 'only' means the whole place", () => {
  it("diet:vegan=only is a 100% vegan place", () => {
    const result = inferTagsAndVegan({ ...base, vegan: "only" });
    expect(result.isVegan).toBe(true);
    expect(result.isVegetarian).toBe(true);
    expect(result.tags).toContain("vegan");
  });

  it("diet:vegan=yes means vegan options: not 100% vegan, not vegetarian, tagged Veg-friendly", () => {
    const result = inferTagsAndVegan({ ...base, vegan: "yes" });
    expect(result.isVegan).toBeFalsy();
    expect(result.isVegetarian).toBeFalsy();
    expect(result.tags).toContain("vegan_options");
    expect(result.tags).not.toContain("vegan");
  });

  it("diet:vegan=limited is Veg-friendly, and diet:vegetarian=yes promises nothing vegan", () => {
    const limited = inferTagsAndVegan({ ...base, vegan: "limited" });
    expect(limited.isVegan).toBeFalsy();
    expect(limited.isVegetarian).toBeFalsy();
    expect(limited.tags).toContain("vegan_options");

    const vegetarian = inferTagsAndVegan({ ...base, vegetarian: "yes" });
    expect(vegetarian.isVegan).toBeFalsy();
    expect(vegetarian.isVegetarian).toBeFalsy();
    expect(vegetarian.tags).not.toContain("vegan_options");
  });

  it("diet:vegetarian=only is vegetarian but not vegan", () => {
    const result = inferTagsAndVegan({ ...base, vegetarian: "only" });
    expect(result.isVegetarian).toBe(true);
    expect(result.isVegan).toBeFalsy();
  });

  it("a vegan cuisine tag still counts, and a place with no diet tags is neither", () => {
    expect(inferTagsAndVegan({ ...base, cuisine: "vegan" }).isVegan).toBe(true);
    const plain = inferTagsAndVegan(base);
    expect(plain.isVegan).toBeFalsy();
    expect(plain.tags).not.toContain("vegan_options");
  });
});
