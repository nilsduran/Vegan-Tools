import { classifyIngredients, correctProduct } from "@vegan-tools/domain";
import { describe, expect, it } from "vitest";
import { CLASSIFIER_VERSION, type ProductResult } from "@vegan-tools/domain";
import { applyNothingAnimal, applyResearch as apply, researchedList, firstRecords, isDoubtfulOnly, isUnjudgedObject, needsResearch, pickPrimaryRecord } from "./product-resolver.js";
import { finalizeProductResearch, finalizeScanAnswer, isBrandSite, listAppearsInText, productCategoryOf, saysWholeRangeIsVegan } from "./universal-analyzer.js";

/** The list found on the web, judged by the rules in the place of Decision 2. */
function applyResearch(gtin: string, base: ProductResult | undefined, research: ReturnType<typeof finalizeProductResearch>) {
  const list = researchedList(research);
  return apply(gtin, base, research, list ? classifyIngredients(list, { assurance: "unverified" }) : undefined);
}

function record(overrides: Partial<ProductResult>): ProductResult {
  return {
    gtin: "8719327023839",
    verdict: "unknown",
    assurance: "external",
    definitive: false,
    reason: "",
    matchedIngredients: [],
    findings: [],
    classifierVersion: CLASSIFIER_VERSION,
    traces: [],
    revision: 1,
    evidence: [],
    ...overrides,
  };
}

const emptyFoodRecord = record({
  productName: "SPF50 Face Fluid",
  category: "food",
  evidence: [{ id: "off", sourceType: "open_food_facts", sourceName: "Open Food Facts", capturedAt: "", market: "ES", traces: [] }],
});

describe("firstRecords", () => {
  const never = new Promise<ProductResult | undefined>(() => {});

  it("answers as soon as one database has the product", async () => {
    expect(await firstRecords([Promise.resolve(emptyFoodRecord), never, never])).toEqual([emptyFoodRecord]);
  });

  it("waits for every database before saying nobody has it, and survives a failed one", async () => {
    const errors: unknown[] = [];
    const late = new Promise<ProductResult>((resolve) => setTimeout(() => resolve(emptyFoodRecord), 10));
    const failed = Promise.reject(new Error("down"));
    expect(await firstRecords([failed, Promise.resolve(undefined), late], (error) => errors.push(error))).toEqual([emptyFoodRecord]);
    expect(errors).toHaveLength(1);
    expect(await firstRecords([Promise.resolve(undefined), Promise.reject(new Error("down"))])).toEqual([]);
  });
});

describe("pickPrimaryRecord", () => {
  it("prefers a record with ingredients over an empty one from a higher-priority database", () => {
    const withIngredients = record({
      category: "beauty",
      verdict: "probably_vegan",
      evidence: [{ id: "obf", sourceType: "open_beauty_facts", sourceName: "OBF", capturedAt: "", market: "ES", traces: [], ingredientsText: "Aqua, Glycerin" }],
    });
    expect(pickPrimaryRecord([emptyFoodRecord, withIngredients])).toBe(withIngredients);
  });

  it("takes the most restrictive verdict when records with data disagree", () => {
    const vegan = record({ verdict: "probably_vegan", evidence: [{ id: "a", sourceType: "open_food_facts", sourceName: "", capturedAt: "", market: "ES", traces: [], ingredientsText: "sugar" }] });
    const milk = record({ verdict: "vegetarian", evidence: [{ id: "b", sourceType: "open_beauty_facts", sourceName: "", capturedAt: "", market: "ES", traces: [], ingredientsText: "sugar, milk" }] });
    expect(pickPrimaryRecord([vegan, milk])?.verdict).toBe("vegetarian");
  });

  it("asks the web when nothing has ingredients", () => {
    expect(needsResearch(emptyFoodRecord)).toBe(true);
    expect(needsResearch(undefined)).toBe(true);
  });
});

describe("applyResearch", () => {
  const sources = [{ url: "https://brand.example/spf50", title: "brand.example" }];

  it("judges a web-found ingredient list with the rules and fixes a misfiled category", () => {
    const result = applyResearch("8719327023839", emptyFoodRecord, finalizeProductResearch(
      { found: true, productName: "SPF50 Face Fluid", brand: "Brand", category: "cosmetic", ingredientsText: "Aqua, Homosalate, Glycerin, Tocopherol", manufacturerVeganClaim: true },
      sources,
    ));
    expect(result).toMatchObject({ category: "beauty", brand: "Brand", verdict: "probably_vegan", assurance: "unverified" });
    expect(result?.evidence.at(-1)).toMatchObject({ sourceType: "automated_extraction", sourceUrl: sources[0]!.url });
  });

  it("finds animal ingredients in a web-found cosmetic list", () => {
    const result = applyResearch("1", undefined, finalizeProductResearch(
      { found: true, productName: "Lip balm", category: "cosmetic", ingredientsText: "Cera Alba, Lanolin, Ricinus Communis Seed Oil" },
      sources,
    ));
    expect(result?.verdict).not.toMatch(/vegan/);
  });

  it("ignores an answer without web sources (possible invention)", () => {
    const research = finalizeProductResearch({ found: true, productName: "X", ingredientsText: "water" }, []);
    expect(research.found).toBe(false);
    expect(applyResearch("1", undefined, research)).toBeUndefined();
  });

  it("never turns an automatic materials judgement into a definitive vegan", () => {
    const result = applyResearch("1", undefined, finalizeProductResearch(
      { found: true, productName: "Canvas bag", category: "clothing", verdict: "vegan", reason: "Cotton canvas." },
      sources,
    ));
    expect(result?.verdict).toBe("probably_vegan");
  });

  it("keeps the reason about the materials in both languages, and a correction replaces both", () => {
    const result = applyResearch("1", undefined, finalizeProductResearch(
      { found: true, productName: "Boots", category: "clothing", verdict: "non_vegetarian", reason: "The upper is leather.", reasonCa: "La part superior és de cuir." },
      sources,
    ))!;
    expect(result).toMatchObject({ reason: "The upper is leather.", reasonCa: "La part superior és de cuir." });
    const corrected = correctProduct(result, { verdict: "vegan", reason: "Synthetic version.", correctedAt: "2026-12-30T00:00:00.000Z" });
    expect(corrected).toMatchObject({ reason: "Synthetic version.", reasonCa: undefined });
  });
});

describe("a product without ingredients of a brand that is all vegan", () => {
  const sources = [{ url: "https://shop.example/p" }];
  const page = { url: "https://violifefoods.com/about", title: "violifefoods.com" };
  const found = { ...finalizeProductResearch({ found: true, productName: "Block", category: "food" }, sources), veganBrandPage: page };

  it("is probably vegan, never vegan, and shows the page of the brand", () => {
    const result = applyResearch("1", emptyFoodRecord, found);
    expect(result).toMatchObject({ verdict: "probably_vegan", definitive: false, assurance: "unverified" });
    expect(result?.evidence.at(-1)?.sourceUrl).toBe(page.url);
    expect(applyResearch("1", emptyFoodRecord, { ...found, veganBrandPage: undefined })?.verdict).toBe("unknown");
  });

  it("does not outrank an ingredient list, nor a database that says that it is not vegan", () => {
    expect(applyResearch("1", emptyFoodRecord, { ...found, ingredientsText: "water, milk, salt" })?.verdict).toBe("vegetarian");
    expect(applyResearch("1", { ...emptyFoodRecord, verdict: "probably_vegetarian" }, found)?.verdict).toBe("probably_vegetarian");
    const claimed = { ...found, manufacturerVeganClaim: true };
    expect(applyResearch("1", { ...emptyFoodRecord, verdict: "non_vegetarian" }, claimed)?.verdict).toBe("non_vegetarian");
  });

  it("only believes the brand's own website", () => {
    expect(isBrandSite("https://www.violifefoods.com/faq", "Violife")).toBe(true);
    expect(isBrandSite("https://www.dr-martens.com/x", "Dr. Martens")).toBe(true);
    expect(isBrandSite("https://shop.example/violife", "Violife")).toBe(false);
    expect(isBrandSite("https://www.bio.com", "Bio")).toBe(false);
    expect(isBrandSite("no és una adreça", "Violife")).toBe(false);
  });

  it("only believes that everything is vegan when the page says it, without exceptions", () => {
    for (const text of [
      "All of our products are 100% vegan and always will be.",
      "FAQ. Are they vegan? Yes, all our products are certified vegan!",
      "Tots els nostres productes són 100 % vegans.",
      "Todos nuestros productos son totalmente veganos.",
    ]) expect(saysWholeRangeIsVegan(text), text).toBe(true);
    for (const text of [
      "Not all of our products are vegan.",
      "Almost all our products are vegan.",
      "No todos nuestros productos son veganos.",
      "All our products are vegetarian and many vegan.",
      "All our products are vegan except the honey biscuits.",
      "All our products are vegan friendly.",
      "All our products are vegan or vegetarian.",
      "All our vegan products are made in Greece.",
      "All products are 100% natural. Try our 100% vegan burger.",
      "We are a 100% vegan brand.",
    ]) expect(saysWholeRangeIsVegan(text), text).toBe(false);
  });
});

describe("an object known only by its name", () => {
  const game = record({ productName: "Zelda, Nintendo Switch", category: "other" });
  const judged = (subject: string, verdict: string, concerns: string[] = []) => finalizeScanAnswer({ subject, title: "", verdict, reason: "", concerns });

  it("is probably vegan when nothing in it could be animal", () => {
    expect(isUnjudgedObject(game)).toBe(true);
    expect(applyNothingAnimal(game, judged("other", "vegan"))).toMatchObject({ verdict: "probably_vegan", definitive: false });
  });

  it("stays unknown when there is any doubt", () => {
    for (const answer of [
      judged("other", "unknown"),
      judged("clothing", "non_vegetarian"),
      judged("clothing", "probably_vegan"),
      judged("other", "probably_vegan", ["glue"]),
      judged("cosmetic", "probably_vegan"),
      judged("food", "probably_vegan"),
    ]) expect(applyNothingAnimal(game, answer)).toBe(game);
  });

  it("does not call probably vegan, in a photo or a link either, a thing that the model itself doubts", () => {
    expect(judged("other", "probably_vegan", ["Animal skin for the drum head"]).verdict).toBe("unknown");
    expect(judged("cosmetic", "vegan", ["Beeswax"]).verdict).toBe("unknown");
    expect(judged("clothing", "non_vegetarian", ["Leather"]).verdict).toBe("non_vegetarian");
    expect(judged("activity", "probably_vegan", ["Wild birds nearby"]).verdict).toBe("probably_vegan");
  });

  it("does not judge food, cosmetics or what already has an answer by the name", () => {
    expect(isUnjudgedObject({ ...game, category: "food" })).toBe(false);
    expect(isUnjudgedObject({ ...game, category: "beauty" })).toBe(false);
    expect(isUnjudgedObject({ ...game, verdict: "non_vegetarian" })).toBe(false);
    expect(isUnjudgedObject(undefined)).toBe(false);
  });
});

describe("citation check", () => {
  const list = "Aqua, C12-15 Alkyl Benzoate, Butyl Methoxydibenzoylmethane, Ethylhexyl Salicylate, Glycerin, Octocrylene, Niacinamide, Dimethicone";

  it("accepts a list that is on the cited page", () => {
    expect(listAppearsInText(list, `<p>Ingredients: AQUA, C12-15 ALKYL BENZOATE, BUTYL METHOXYDIBENZOYLMETHANE, ETHYLHEXYL SALICYLATE, GLYCERIN, OCTOCRYLENE, NIACINAMIDE, DIMETHICONE.</p>`)).toBe(true);
  });

  it("rejects a list the page does not contain", () => {
    expect(listAppearsInText(list, "Our best sunscreen. Buy now. Aqua and glycerin.")).toBe(false);
  });

  it("maps free-text categories", () => {
    expect(productCategoryOf("Sunscreen / Face Fluid")).toBe("cosmetic");
    expect(productCategoryOf("Leather boots")).toBe("clothing");
    expect(productCategoryOf("Breakfast cereal")).toBe("other");
  });
});

describe("products whose database record has ingredients", () => {
  const glycerinOnly = record({
    productName: "moisturiser",
    category: "beauty",
    brand: "",
    verdict: "probably_vegetarian",
    findings: [{ id: "glycerol", name: "Glycerol", matchedAlias: "glycerin", status: "ambiguous", reason: "", substitutions: [] }],
    evidence: [{ id: "obf", sourceType: "open_beauty_facts", sourceName: "Open Beauty Facts", capturedAt: "", market: "ES", traces: [], ingredientsText: "aqua, glycerin" }],
  });
  const sources = [{ url: "https://brand.example/moisturiser" }];

  it("still searches when the only doubt is a dual-origin ingredient, or the brand is missing", () => {
    expect(isDoubtfulOnly(glycerinOnly)).toBe(true);
    expect(needsResearch(glycerinOnly)).toBe(true);
    expect(needsResearch({ ...glycerinOnly, verdict: "probably_vegan", findings: [] })).toBe(true); // no brand
    expect(needsResearch({ ...glycerinOnly, verdict: "probably_vegan", findings: [], brand: "Brand" })).toBe(false);
    expect(needsResearch({ ...glycerinOnly, verdict: "vegetarian", brand: "Brand", findings: [{ id: "milk", name: "Milk", matchedAlias: "milk", status: "vegetarian", reason: "", substitutions: [] }] })).toBe(false);
  });

  it("keeps the database list, adds the brand and lets a manufacturer vegan statement settle the doubt", () => {
    const result = applyResearch("5060144640024", glycerinOnly, finalizeProductResearch(
      { found: true, productName: "Bulldog Original Moisturiser", brand: "Bulldog", category: "cosmetic", manufacturerVeganClaim: true },
      sources,
    ));
    expect(result).toMatchObject({ brand: "Bulldog", verdict: "probably_vegan", productName: "moisturiser" });
    expect(result?.findings).toEqual(glycerinOnly.findings);
  });

  it("never settles a clearly animal ingredient with a vegan statement", () => {
    const withBeeswax = { ...glycerinOnly, verdict: "vegetarian" as const, findings: [{ id: "beeswax", name: "Beeswax", matchedAlias: "cera alba", status: "vegetarian" as const, reason: "", substitutions: [] }] };
    const result = applyResearch("1", withBeeswax, finalizeProductResearch({ found: true, brand: "X", manufacturerVeganClaim: true }, sources));
    expect(result?.verdict).toBe("vegetarian");
  });
});
