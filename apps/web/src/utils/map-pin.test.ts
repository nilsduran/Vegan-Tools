import { describe, expect, it } from "vitest";
import { getCuisineIcon } from "./cuisine-icon";
import { glyphForEmoji } from "./cuisine-glyph";
import { pinHtml, pinSize } from "./map-pin";

const pin = { diet: "all_vegan", cuisine: "🍔", featured: false, selected: false } as const;

describe("map pins", () => {
  it("only makes the open pin larger, whether it is featured or not", () => {
    expect(pinSize(true)[0]).toBeGreaterThan(pinSize(false)[0]);
    const width = (html: string) => /width:(\d+)px/.exec(html)?.[1];
    expect(width(pinHtml({ ...pin, featured: true }))).toBe(width(pinHtml(pin)));
  });

  it("colours the pin by diet and keeps gold for the featured ones", () => {
    expect(pinHtml(pin)).toContain("--diet-vegan");
    expect(pinHtml({ ...pin, diet: "vegetarian" })).toContain("--diet-vegetarian");
    expect(pinHtml({ ...pin, diet: "unknown" })).toContain("--diet-mixed");
    expect(pinHtml(pin)).not.toContain("map-pin-gold");
    expect(pinHtml({ ...pin, featured: true })).toContain("map-pin-gold");
  });

  it("shows the rating only when it is given one", () => {
    expect(pinHtml(pin)).not.toContain("<text");
    expect(pinHtml({ ...pin, rating: "4,9" })).toContain(">4,9</text>");
  });

  it("has a drawing for every cuisine the app recognises", () => {
    for (const cuisine of ["pizza", "sushi", "ramen", "burger", "kebab", "falafel", "bakery", "coffee", "ice_cream", "curry", "tapas", "mexican", "beer", "cocktail", "salad", "pasta", "paella", "dumpling", "brunch", "croissant", ""]) {
      const emoji = getCuisineIcon({ name: "Local", cuisine, tags: [cuisine] } as never);
      expect(glyphForEmoji(emoji), `${cuisine}: ${emoji}`).toBeDefined();
    }
  });
});
