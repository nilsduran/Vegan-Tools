import { classifyDecision, uncheckedList } from "@vegan-tools/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import { looksLikeCosmetic, lookupOpenFoodFacts } from "./open-food-facts.js";
import { rulesJudge } from "./rules-judge.test-helper.js";

describe("Open Food Facts classification", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses Open Food Facts' vegan mark when ingredients do not conflict", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      status: "success",
      product: {
        product_name: "Plant-based spread",
        brands: "Example",
        ingredients_analysis_tags: ["en:vegan"],
        labels_tags: [],
        last_modified_t: 1_782_000_000,
      },
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })));

    const product = await lookupOpenFoodFacts("3017620422003", rulesJudge);
    expect(product?.verdict).toBe("vegan");
    expect(product?.definitive).toBe(false);
    expect(product?.reason).toContain("marks this product as vegan");
  });

  it("does not let a vegan mark override a conflicting animal ingredient", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      product: {
        ingredients_text: "Sugar, milk powder",
        ingredients_analysis_tags: ["en:vegan"],
      },
    }), { status: 200 })));

    const product = await lookupOpenFoodFacts("3017620422003", rulesJudge);
    expect(product?.verdict).toBe("vegetarian");
  });

  it("classifies Nutella's French ingredients as vegetarian, never vegan", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      product: {
        product_name: "Nutella",
        ingredients_text:
          "Sucre, huile de palme, NOISETTES 13%, cacao maigre 7,4%, LAIT écrémé en poudre 6,6%, LACTOSERUM en poudre, lécithines [SOJA], vanilline.",
        ingredients_analysis_tags: [
          "en:palm-oil",
          "en:non-vegan",
          "en:maybe-vegetarian",
        ],
      },
    }), { status: 200 })));

    const product = await lookupOpenFoodFacts("3017620422003", rulesJudge);
    expect(product?.verdict).toBe("vegetarian");
    expect(product?.matchedIngredients).toEqual(expect.arrayContaining(["Milk", "Whey"]));
    expect(product?.reason).toContain("Milk");
  });

  it("never interprets a non-vegan tag as a vegan mark", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      product: {
        ingredients_analysis_tags: ["en:non-vegan", "en:maybe-vegetarian"],
      },
    }), { status: 200 })));

    const product = await lookupOpenFoodFacts("3017620422003", rulesJudge);
    expect(product?.verdict).toBe("probably_vegetarian");
  });

  it("treats a plant-based category without ingredients as probably vegan", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      product: {
        product_name: "Breadsticks",
        categories_tags: ["en:plant-based-foods", "en:breads"],
        image_ingredients_url: "https://images.openfoodfacts.org/images/products/label.jpg",
      },
    }), { status: 200 })));

    const product = await lookupOpenFoodFacts("3017620422003", rulesJudge);
    expect(product?.verdict).toBe("probably_vegan");
    expect(product?.ingredientsImageUrl).toContain("images.openfoodfacts.org");
  });

  it.each([
    ["Apple", ["en:apples"], "vegan"],
    ["Apple pie", ["en:apple-pies"], "probably_vegetarian"],
    ["Dark chocolate 70%", ["en:dark-chocolates"], "probably_vegan"],
  ])("uses a cautious identity inference for %s without ingredients", async (
    productName,
    categoriesTags,
    expectedVerdict,
  ) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      product: {
        product_name: productName,
        categories_tags: categoriesTags,
      },
    }), { status: 200 })));

    const product = await lookupOpenFoodFacts("3017620422003", rulesJudge);
    expect(product?.verdict).toBe(expectedVerdict);
  });

  it("does not trust an incomplete default text: other languages and allergens count (real Nutella data)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      product: {
        product_name: "Nutella",
        ingredients_text: "sugar, palm oil",
        ingredients_text_en: "sugar, palm oil",
        ingredients_text_es: "AZÚCAR, ACEITE VEGETAL, AVELLANAS (13%), LECHE DESCREMADA EN POLVO (8,7%), CACAO MAGRO EN POLVO",
        allergens_tags: ["en:milk", "en:nuts", "en:soybeans"],
        ingredients_analysis_tags: ["en:palm-oil", "en:maybe-vegan", "en:vegetarian"],
      },
    }), { status: 200 })));

    const product = await lookupOpenFoodFacts("3017620422003", rulesJudge);
    expect(product?.verdict).toBe("vegetarian");
  });

  it("never calls vegan a product whose declared allergens include milk", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      product: { ingredients_text: "sugar, cocoa butter", allergens_tags: ["en:milk"] },
    }), { status: 200 })));

    const product = await lookupOpenFoodFacts("3017620422003", rulesJudge);
    expect(product?.verdict).toBe("probably_vegetarian");
  });

  it("retries once when Open Food Facts answers with an error page", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("<html>busy</html>", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ product: { ingredients_text: "gelatina, azúcar" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const product = await lookupOpenFoodFacts("3103220044544", rulesJudge);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(product?.verdict).toBe("non_vegetarian");
  });
});

describe("cosmetics filed in Open Food Facts", () => {
  it("recognises them by category in any language or by their name", () => {
    // Real record: Altruist sunscreen, added to the food database in Dutch.
    expect(looksLikeCosmetic({
      product_name: "Altruist Dermatologist SPF50 Face Fluid",
      categories_tags: ["nl:Verzorging", "nl:Zonbescherming", "nl:Zonnebrand", "nl:Zonnebrand mini"],
    })).toBe(true);
    expect(looksLikeCosmetic({ product_name: "Crema solar SPF 30", categories_tags: [] })).toBe(true);
    expect(looksLikeCosmetic({ product_name: "Shampoo", categories_tags: ["fr:soins-capillaires"] })).toBe(true);
    // Food stays food.
    expect(looksLikeCosmetic({ product_name: "Sunflower oil", categories_tags: ["en:plant-based-foods", "en:sunflower-oils"] })).toBe(false);
    expect(looksLikeCosmetic({ product_name: "Soap nuts cookies", categories_tags: ["en:biscuits"] })).toBe(false);
  });
});

describe("Open Food Facts when nobody can judge the list", () => {
  it("does not let a vegan label answer on its own", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ product: { product_name: "Biscuits", ingredients_text: "wheat, sugar, miód", labels_tags: ["en:vegan"] } }))));
    const product = await lookupOpenFoodFacts("3017620422003", async (text) => uncheckedList(text));
    expect(product?.verdict).toBe("unknown");
    vi.unstubAllGlobals();
  });
});

describe("Open Food Facts when the list is animal with nothing singled out", () => {
  it("keeps the vegan label from overriding it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ product: { product_name: "Stew", ingredients_text: "beans, onion, suet", labels_tags: ["en:vegan"] } }))));
    const product = await lookupOpenFoodFacts("3017620422003", async (text) =>
      classifyDecision(text, { whole: { slaughter: 0.9 }, parts: [] }, { assurance: "external" }));
    expect(product?.verdict).toBe("non_vegetarian");
    vi.unstubAllGlobals();
  });
});
