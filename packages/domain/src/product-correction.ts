/**
 * @file product-correction.ts
 * @description Puts a person's correction on top of what the databases or the web said about a product.
 */

import type { IngredientStatus, ProductCorrection, ProductResult } from "./schemas.js";

/** The ingredients that would contradict each verdict if they were still pointed out. */
const CONTRADICTED: Partial<Record<ProductResult["verdict"], IngredientStatus[]>> = {
  vegan: ["ambiguous", "vegetarian", "non_vegetarian"],
  probably_vegan: ["vegetarian", "non_vegetarian"],
  vegetarian: ["non_vegetarian"],
  probably_vegetarian: ["non_vegetarian"],
};

export function correctProduct(product: ProductResult, correction: ProductCorrection): ProductResult {
  const contradicted = CONTRADICTED[correction.verdict] ?? [];
  return {
    ...product,
    verdict: correction.verdict,
    reason: correction.reason,
    reasonCa: correction.reasonCa,
    definitive: false,
    findings: product.findings.filter(({ status }) => !contradicted.includes(status)),
    correction,
  };
}
