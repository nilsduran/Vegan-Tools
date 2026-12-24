import { describe, expect, it } from "vitest";
import { classifyIngredients } from "./classifier.js";
import { isUncoveredLanguage } from "./label-language.js";

const verdictOf = (text: string) => classifyIngredients(text, { assurance: "label_based" }).verdict;

// All of these came out as "probably vegan" until version 2026.12.3.
describe("everyday animal words missing from the taxonomy", () => {
  const animalLists: Record<string, string[]> = {
    de: ["Weizenmehl, Zucker, Eier", "Nudeln, Hähnchen, Salz", "Kartoffeln, Sahne", "Zucker, Hühnereiweiß", "Garnelen, Knoblauch", "Sonnenblumenöl, Kasein"],
    it: ["farina, uovo, sale", "maiale, sale, spezie", "farina, albume", "pomodoro, gamberetti", "patate, agnello"],
    fr: ["pommes de terre, morue", "lapin, moutarde", "haricots, saucisses", "légumes, mouton"],
    pt: ["farinha de trigo, açúcar, queijo", "tomate, sal, atum", "arroz, frango", "farinha, ovos, manteiga", "salada de polvo", "peito de peru, sal"],
    gl: ["fariña, queixo", "patacas, polbo"],
  };
  for (const [language, lists] of Object.entries(animalLists)) {
    it.each(lists)(`${language}: %s`, (text) => expect(verdictOf(text)).toMatch(/^(vegetarian|non_vegetarian)$/));
  }

  it.each([
    "cacao en polvo, azúcar", "choco crispies: arroz, azúcar, cacao", "café del Perú, cacao de Perú", "leite de coco, açúcar",
    "farinha de trigo, manteiga de amendoim, bebida de aveia", "Weizenmehl, Zucker, Hefe, Salz", "pflanzliches Eiweiß, Wasser",
    "Sojasahne, Zucker, Wasser", "calamari vegani, sale", "farina, zucchero, olio di girasole",
  ])("still reads as plant-based: %s", (text) => expect(verdictOf(text)).toBe("probably_vegan"));
});

describe("lists in a language the animal words do not cover", () => {
  it.each([
    "tarwebloem, suiker, kaas, zout", "mąka pszenna, cukier, jaja, mleko, masło", "făină de grâu, zahăr, brânză", "amidon, lapte, ouă", "hvedemel, sukker, mælk, æg",
    "irina, azukrea, gazta, arrautza", "小麦粉, 砂糖, 卵, 牛乳, バター, 食塩", "αλεύρι, ζάχαρη, τυρί, αυγό", "мука, сахар, яйца, молоко", "طحين، سكر، حليب",
  ])("are not vegan just because nothing was recognised: %s", (text) => expect(verdictOf(text)).not.toMatch(/vegan/));

  it("a pack in several languages is read in the ones it covers", () => {
    expect(verdictOf("ES: harina de trigo, azúcar, sal. NL: tarwebloem, suiker, zout. PL: mąka pszenna, cukier, sól")).toBe("probably_vegan");
    expect(verdictOf("EN: chickpeas, sesame, oil. JA: ひよこ豆, ごま, 植物油, 食塩, レモン果汁, にんにく")).toBe("probably_vegan");
  });

  it("does not mistake short covered lists for another language", () => {
    for (const text of ["cigrons, tahina, llimona", "tomate, sal", "tofu, seitan", "kala namak, chickpeas", "arròs, algues nori", "lentils"]) {
      expect(isUncoveredLanguage(text), text).toBe(false);
    }
  });
});
