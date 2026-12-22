import { describe, expect, it } from "vitest";
import { classifyIngredients } from "./classifier.js";

// Everyday Catalan (and some Spanish and English) animal words that neither the hand-written
// dictionary nor the Open Food Facts lexicon knew: they came out as "probably vegan".
describe("Catalan animal terms", () => {
  it.each([
    "pasta, gambes",
    "arròs, musclos",
    "arròs, sípia",
    "pa, sobrassada",
    "fuet",
    "llonganissa",
    "bacó",
    "conill",
    "pop a la gallega",
    "seitons en vinagre",
  ])("reads %s as not vegetarian", (text) => {
    expect(classifyIngredients(text).verdict).toBe("non_vegetarian");
  });

  it.each(["mató", "brossa", "quallada", "albúmina", "albumin", "lisozim"])("reads %s as dairy or egg", (text) => {
    expect(classifyIngredients(text).verdict).toBe("vegetarian");
  });

  it("flags L-cysteine and hyphenated E471 as possibly animal", () => {
    expect(classifyIngredients("farina, L-cisteïna").verdict).toBe("probably_vegetarian");
    expect(classifyIngredients("mono- i diglicèrids d'àcids grassos").verdict).toBe("probably_vegetarian");
  });

  it("does not read plant albumin or popcorn as animal", () => {
    expect(classifyIngredients("albúmina de pèsol").verdict).not.toBe("vegetarian");
    expect(classifyIngredients("crispetes, pop corn").verdict).not.toBe("non_vegetarian");
  });
});
