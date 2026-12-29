/**
 * @file product-resolver.ts
 * @description Turns a barcode into the best answer available, for any product.
 *
 * 1. Every Open Facts database is asked; their records are combined, and a record
 *    with an ingredient list wins over an empty one (products are often filed in the
 *    wrong database, e.g. a sunscreen in Open Food Facts with no ingredients).
 * 2. When no record has ingredients, or no database knows the barcode, a web search
 *    identifies the product and looks for its published ingredient list.
 * 3. An ingredient list, wherever it comes from, is judged by the rule engine. A list
 *    found on the web without any source is discarded. Web results are never
 *    definitive and are marked as automatic.
 */

import {
  capAutomatedVerdict,
  classifyIngredients,
  CLASSIFIER_VERSION,
  type Evidence,
  type ProductResult,
  type UniversalScanResult,
} from "@vegan-tools/domain";
import type { ProductResearch } from "./universal-analyzer.js";

/** Cosmetic INCI names that the food-oriented dictionary would not recognise. */
export function normalizeCosmeticIngredients(text: string): string {
  return text
    .replace(/\bcera\s+alba\b/gi, "beeswax")
    .replace(/\bmel\b/gi, "honey")
    .replace(/\bci\s*75470\b/gi, "carmine")
    .replace(/\blanolin\s+cera\b/gi, "lanolin")
    .replace(/\bshellac\s+cera\b/gi, "shellac")
    .replace(/\bsnail\s+secretion\s+filtrate\b/gi, "snail mucin");
}

/** Name to show for a web source; search redirect links do not say which site they lead to. */
function sourceLabel(source: { url: string; title?: string }): string {
  if (source.title?.trim()) return source.title.trim();
  const host = new URL(source.url).hostname;
  return host.endsWith("vertexaisearch.cloud.google.com") ? "Web search" : host;
}

const SEVERITY: Record<ProductResult["verdict"], number> = {
  non_vegetarian: 5,
  vegetarian: 4,
  probably_vegetarian: 3,
  unknown: 2,
  probably_vegan: 1,
  vegan: 0,
};

export function hasIngredientData(product: ProductResult): boolean {
  return product.evidence.some((evidence) => Boolean(evidence.ingredientsText?.trim())) || product.findings.length > 0;
}

/**
 * The records found, without waiting for databases that cannot add anything: Open Facts
 * files each barcode in one database only (the others answer "product found with a
 * different product type"), so the first product found is the only one. Beauty Facts
 * sometimes takes 3 s to say it does not have a food.
 */
export function firstRecords(
  lookups: Array<Promise<ProductResult | undefined>>,
  onError: (error: unknown) => void = () => {},
): Promise<ProductResult[]> {
  return new Promise((resolve) => {
    let pending = lookups.length;
    if (pending === 0) resolve([]);
    for (const lookup of lookups) {
      lookup
        .then((record) => {
          if (record) resolve([record]);
        }, onError)
        .finally(() => {
          pending -= 1;
          if (pending === 0) resolve([]);
        });
    }
  });
}

/**
 * Picks the record to answer with. Records with ingredient data win; among them the
 * most restrictive verdict wins (precaution). Without data, the first record found
 * (food, beauty, products, in that order) only provides the product's identity.
 */
export function pickPrimaryRecord(records: ProductResult[]): ProductResult | undefined {
  const withData = records.filter(hasIngredientData);
  if (withData.length > 0) {
    return withData.reduce((best, next) => (SEVERITY[next.verdict] > SEVERITY[best.verdict] ? next : best));
  }
  return records.find((record) => record.verdict !== "unknown") ?? records[0];
}

/** Doubtful only because of dual-origin ingredients (glycerin, E471), with nothing clearly animal. */
export function isDoubtfulOnly(product: ProductResult): boolean {
  return (
    product.verdict === "probably_vegetarian" &&
    product.findings.length > 0 &&
    product.findings.every((finding) => finding.status === "ambiguous" || finding.status === "vegan")
  );
}

/**
 * Whether a web search can improve the answer: no ingredients anywhere, a verdict
 * that is doubtful only because of dual-origin ingredients (a manufacturer's vegan
 * statement can settle it), or a non-food product without a brand (the brand is
 * what the cruelty-free check needs).
 */
export function needsResearch(primary: ProductResult | undefined): boolean {
  if (!primary || !hasIngredientData(primary)) return true;
  if (isDoubtfulOnly(primary)) return true;
  return primary.category !== undefined && primary.category !== "food" && !primary.brand?.trim();
}

function categoryOf(research: ProductResearch): ProductResult["category"] {
  if (research.category === "food") return "food";
  if (research.category === "cosmetic") return "beauty";
  return "other";
}

/** Combines what the databases knew with what the web search found. */
export function applyResearch(gtin: string, base: ProductResult | undefined, research: ProductResearch): ProductResult | undefined {
  if (!research.found && !base) return undefined;
  if (base && hasIngredientData(base)) return completeKnownProduct(base, research);

  const category = research.found ? categoryOf(research) : base?.category;
  const evidence: Evidence[] = [...(base?.evidence ?? [])];
  const webSource = research.sources[0];
  const product: ProductResult = {
    gtin,
    productName: base?.productName || research.productName,
    brand: base?.brand || research.brand,
    imageUrl: base?.imageUrl,
    ingredientsImageUrl: base?.ingredientsImageUrl,
    verdict: base?.verdict ?? "unknown",
    assurance: base?.assurance ?? "unverified",
    definitive: false,
    reason: base?.reason ?? "No trustworthy product evidence was found. Scan the current ingredient label.",
    matchedIngredients: base?.matchedIngredients ?? [],
    findings: base?.findings ?? [],
    classifierVersion: CLASSIFIER_VERSION,
    traces: base?.traces ?? [],
    verifiedAt: base?.verifiedAt,
    revision: 1,
    evidence,
    category,
    isBeautyProduct: category === "beauty" || base?.isBeautyProduct,
    crueltyFree: base?.crueltyFree,
    crueltyFreeCertifications: base?.crueltyFreeCertifications,
    labels: base?.labels,
  };

  const listFound = Boolean(research.ingredientsText?.trim()) && research.sources.length > 0;
  if (listFound && webSource) {
    const text = research.ingredientsText!.trim();
    const analysis = classifyIngredients(category === "beauty" ? normalizeCosmeticIngredients(text) : text, {
      assurance: "unverified",
      verifiedVeganClaim: false,
    });
    evidence.push({
      id: `web-${gtin}`,
      sourceType: "automated_extraction",
      sourceName: sourceLabel(webSource),
      sourceUrl: webSource.url,
      capturedAt: new Date().toISOString(),
      market: "ES",
      ingredientsText: text,
      traces: analysis.traces,
    });
    let verdict = analysis.verdict;
    let reason = analysis.reason;
    const onlyDoubtful = !analysis.findings.some((finding) => finding.status === "vegetarian" || finding.status === "non_vegetarian");
    if (research.manufacturerVeganClaim && onlyDoubtful && (verdict === "probably_vegan" || verdict === "probably_vegetarian")) {
      // A manufacturer statement outranks dual-origin doubts (glycerin, E471), but it was
      // found automatically, so the answer stays "probably".
      verdict = "probably_vegan";
      reason = "The ingredient list found on the web has no clearly animal-derived ingredient, and the manufacturer describes the product as vegan.";
    }
    if (verdict === "vegan") verdict = "probably_vegan";
    return {
      ...product,
      verdict,
      reason,
      assurance: "unverified",
      matchedIngredients: analysis.matchedIngredients,
      findings: analysis.findings,
      traces: analysis.traces,
    };
  }

  // A database says that it is not vegan: what the web says about it in general does not settle that.
  const isKnownAnimal = SEVERITY[product.verdict] > SEVERITY.unknown;
  if (research.found && webSource && !isKnownAnimal) {
    evidence.push({
      id: `web-${gtin}`,
      sourceType: "automated_extraction",
      sourceName: sourceLabel(webSource),
      sourceUrl: webSource.url,
      capturedAt: new Date().toISOString(),
      market: "ES",
      traces: [],
    });
    if (research.manufacturerVeganClaim) {
      return {
        ...product,
        verdict: "probably_vegan",
        reason: "The manufacturer describes the product as vegan, but its ingredient list could not be checked.",
        assurance: "unverified",
      };
    }
    if (research.veganBrandPage) {
      evidence.push({
        id: `brand-${gtin}`,
        sourceType: "automated_extraction",
        sourceName: sourceLabel(research.veganBrandPage),
        sourceUrl: research.veganBrandPage.url,
        capturedAt: new Date().toISOString(),
        market: "ES",
        traces: [],
      });
      return {
        ...product,
        verdict: "probably_vegan",
        reason: "The brand says that all its products are vegan, but the ingredient list of this one could not be checked.",
        assurance: "unverified",
      };
    }
    // Products without ingredient lists (clothing, household goods): automatic judgement of materials.
    const verdict = capAutomatedVerdict(research.verdict ?? "unknown");
    if (verdict !== "unknown") {
      return { ...product, verdict, reason: research.reason || product.reason, assurance: "unverified" };
    }
  }
  return product;
}

/** An object of which only the name is known. Food and cosmetics are never judged by their name. */
export function isUnjudgedObject(product: ProductResult | undefined): product is ProductResult & { productName: string } {
  return product?.category === "other" && product.verdict === "unknown" && Boolean(product.productName?.trim()) && !hasIngredientData(product);
}

/**
 * A video game or a cable has nothing that could be animal. `judged` is what the scanner says of its name:
 * only that is taken from it, because a name does not tell what a pair of shoes is made of.
 */
export function applyNothingAnimal(product: ProductResult, judged: UniversalScanResult): ProductResult {
  // Clothes may always have wool or leather. The model files a few objects there too, and those stay unknown.
  if (judged.subject !== "other" || judged.concerns.length > 0 || SEVERITY[judged.verdict] > SEVERITY.probably_vegan) return product;
  return {
    ...product,
    verdict: "probably_vegan",
    reason: "This kind of product does not usually have anything of animal origin, but its materials could not be checked.",
    assurance: "unverified",
  };
}

/**
 * The database already has the ingredients: keep its list and verdict, and take from
 * the web only what it lacks, the brand (for the cruelty-free check) and a
 * manufacturer's vegan statement, which settles dual-origin doubts (still "probably").
 */
function completeKnownProduct(base: ProductResult, research: ProductResearch): ProductResult {
  if (!research.found) return base;
  const webSource = research.sources[0];
  const product: ProductResult = {
    ...base,
    productName: base.productName || research.productName,
    brand: base.brand?.trim() ? base.brand : research.brand,
  };
  if (research.manufacturerVeganClaim && webSource && isDoubtfulOnly(base)) {
    const doubtful = base.findings.filter((finding) => finding.status === "ambiguous").map((finding) => finding.name).join(", ");
    return {
      ...product,
      verdict: "probably_vegan",
      reason: `The manufacturer describes the product as vegan, which settles the doubt about ${doubtful}.`,
      evidence: [
        ...base.evidence,
        {
          id: `web-${base.gtin}`,
          sourceType: "automated_extraction",
          sourceName: sourceLabel(webSource),
          sourceUrl: webSource.url,
          capturedAt: new Date().toISOString(),
          market: "ES",
          traces: [],
        },
      ],
    };
  }
  return product;
}
