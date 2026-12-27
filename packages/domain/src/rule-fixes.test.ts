import { describe, expect, it } from "vitest";
import { classifyIngredients } from "./classifier.js";

const verdict = (text: string) => classifyIngredients(text, { assurance: "label_based" }).verdict;

/** Mistakes of the rules found when they were compared with an AI on new labels (docs/benchmark-results.md). */
describe("mistakes found by comparing the rules with an AI", () => {
  it("knows plants named after an animal ingredient", () => {
    expect(verdict("Butter beans, water, salt")).toBe("probably_vegan");
    expect(verdict("Oyster mushrooms, soy sauce, ginger")).toBe("probably_vegan");
    expect(verdict("Beguda de soja fermentada, ferments de iogurt seleccionats, sucre")).toBe("probably_vegan");
    expect(verdict("Butter beans, butter, salt")).toBe("vegetarian");
    expect(verdict("Oyster mushrooms, oyster sauce, ginger")).toBe("non_vegetarian");
  });

  it("tells the Portuguese octopus from the Spanish powder", () => {
    expect(verdict("Arroz, polvo, tomate, cebola, azeite")).toBe("non_vegetarian");
    expect(verdict("Cacao en polvo, azúcar, levadura en polvo")).toBe("probably_vegan");
  });

  it("reads more ways of warning about traces", () => {
    expect(classifyIngredients("Farine de blé, sucre, sel. Peut aussi contenir du lait.")).toMatchObject({ verdict: "probably_vegan", traces: ["du lait"] });
    expect(classifyIngredients("Farinha de trigo, açúcar. Pode conter vestígios de leite.")).toMatchObject({ verdict: "probably_vegan", traces: ["leite"] });
  });

  it("does not take a trace warning or a \"free from\" for an ingredient (real labels)", () => {
    for (const text of [
      "WEIZENMEHL, Zucker, Palmöl, Aroma. KANN MILCH ENTHALTEN.",
      "Farine de blé, eau, sel. Présence possible de : Lait, œufs, graines de sésame.",
      "Pâte de cacao, sucre. Traces éventuelles de fruits à coque (noisette, amande) et de lait.",
      "Water, almond, sugar. Free from dairy and gluten. Naturally lactose free.",
    ]) expect(verdict(text), text).toBe("probably_vegan");
    // What comes before, after or in spite of the warning still counts.
    expect(verdict("Weizenmehl, Butter, Salz. Kann Nüsse enthalten.")).toBe("vegetarian");
    expect(verdict("Kann Nüsse enthalten. Weizenmehl, Butter, Salz")).toBe("vegetarian");
    expect(verdict("Farine (peut contenir du soja), beurre, sel")).toBe("vegetarian");
    expect(verdict("Milk, lactase. Lactose free.")).toBe("vegetarian");
  });

  it("reads a word with the mark of a footnote", () => {
    expect(verdict("Pâte de cacao1, sucre de canne1, beurre de cacao1")).toBe("probably_vegan");
    expect(verdict("Sucre1, lait1, cacao1")).toBe("vegetarian");
    expect(verdict("Wheat flour, water, emulsifier E471")).toBe("probably_vegetarian");
  });

  it("doubts E471 and vitamin D3 in more languages", () => {
    for (const text of [
      "Harina de trigo, emulgente: monoglicéridos y diglicéridos de ácidos grasos",
      "Farina di grano, acqua, emulsionante: mono e digliceridi degli acidi grassi",
      "Weizenmehl, Wasser, Emulgator: Mono- und Diglyceride von Speisefettsäuren",
      "Céréales, sucre, sel, vitamine D3",
    ]) expect(verdict(text), text).toBe("probably_vegetarian");
  });

  it("keeps what follows an unclosed parenthesis in a trace warning as ingredients", () => {
    expect(verdict("Wheat flour, salt. May contain nuts (almonds")).toBe("probably_vegan");
    expect(verdict("Wheat flour, salt. May contain nuts (almonds, milk")).toBe("vegetarian");
  });

  it("reads the longest text allowed without slowing down", () => {
    const length = 20_000;
    for (const text of [
      `tracce di${" ".repeat(length)}(`,
      `x${" ".repeat(length)}(`,
      `kann spuren von a${" ".repeat(length)}b`,
      `${"kann ".repeat(length / 5)}(`,
      `${"tracce di ".repeat(length / 10)}(`,
      `tracce di ${"(".repeat(length)}`,
    ]) {
      const start = performance.now();
      classifyIngredients(text);
      expect(performance.now() - start, text.slice(0, 20)).toBeLessThan(2_000);
    }
  });
});
