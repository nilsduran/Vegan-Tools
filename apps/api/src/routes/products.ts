/**
 * @file products.ts
 * @description API routes for product queries, Open Food Facts integration, OCR label extraction, and ingredient classification.
 * Supports barcode verification, user evidence submissions, and rule-based ingredient classification.
 */

import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import {
  classifyIngredients,
  CLASSIFIER_VERSION,
  isValidGtin,
  normalizeGtin,
  type Evidence,
  type ProductResult,
} from "@vegan-tools/domain";
import type { Repository } from "../store.js";
import { lookupOpenFoodFacts } from "../open-food-facts.js";
import { lookupOpenBeautyFacts } from "../open-beauty-facts.js";
import { lookupOpenProductsFacts } from "../open-products-facts.js";
import type { UniversalAnalyzer } from "../universal-analyzer.js";
import { applyNothingAnimal, applyResearch, firstRecords, isUnjudgedObject, needsResearch, pickPrimaryRecord } from "../product-resolver.js";
import type { IngredientExtractor } from "../ingredient-extractor.js";
import { authenticateRequest, createTokenVerifier, type TokenVerifier } from "../auth.js";

const MAX_INGREDIENTS = 20_000;

/** How much a verdict warns against a product. */
const STRICTNESS: Record<ProductResult["verdict"], number> = {
  unknown: 0,
  vegan: 1,
  probably_vegan: 2,
  probably_vegetarian: 3,
  vegetarian: 4,
  non_vegetarian: 5,
};

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface ProductRoutesOptions {
  repo: Repository;
  ingredientExtractor: IngredientExtractor;
  verifyToken?: TokenVerifier;
  /** Web search for products whose ingredients no database has (product-resolver.ts). */
  universalAnalyzer?: UniversalAnalyzer;
}

export async function productRoutes(app: FastifyInstance, options: ProductRoutesOptions) {
  const { repo, ingredientExtractor } = options;
  const verifyToken = options.verifyToken ?? createTokenVerifier();

  // An unknown barcode costs a web search with Gemini.
  app.get<{ Params: { gtin: string }; Querystring: { language?: string } }>("/v1/products/:gtin", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request, reply) => {
    const gtin = normalizeGtin(request.params.gtin);
    if (!isValidGtin(gtin)) {
      return reply.code(400).send({ code: "INVALID_GTIN", message: "Invalid GTIN check digit." });
    }

    const cached = await repo.getProduct(gtin);
    if (cached?.classifierVersion === CLASSIFIER_VERSION) return cached;

    // Every database is asked at once; the one that has the barcode answers (product-resolver.ts).
    const records = await firstRecords(
      [lookupOpenFoodFacts(gtin), lookupOpenBeautyFacts(gtin), lookupOpenProductsFacts(gtin)],
      (error) => request.log.warn({ error }, "Open Facts lookup failed"),
    );
    let product = pickPrimaryRecord(records);

    // Cache only answers worth keeping: a failed web search must be retried next time.
    let cacheable = true;
    if (needsResearch(product) && options.universalAnalyzer) {
      // The page asks about a cosmetic's brand as soon as it has the product: start that
      // search now, alongside this one, instead of after it.
      const brand = product?.category === "beauty" ? product.brand?.split(",")[0]?.trim() : undefined;
      if (brand && request.query.language) {
        options.universalAnalyzer.findBrandEthics(brand, request.query.language === "ca" ? "ca" : "en").catch(() => {});
      }
      // No ingredient list anywhere, or an unknown barcode: search the web.
      try {
        const research = await withTimeout(
          options.universalAnalyzer.researchProduct({ gtin, productName: product?.productName, brand: product?.brand }),
          35_000,
          "Product web search took too long.",
        );
        product = applyResearch(gtin, product, research);
      } catch (error) {
        cacheable = false;
        request.log.warn({ error: error instanceof Error ? error.message : error }, "Product web search failed");
      }
      if (isUnjudgedObject(product)) {
        try {
          const judged = await withTimeout(
            options.universalAnalyzer.analyzeText({ text: [product.productName, product.brand].filter(Boolean).join(". ") }, "en"),
            15_000,
            "Judging the product by its name took too long.",
          );
          product = applyNothingAnimal(product, judged);
        } catch (error) {
          cacheable = false;
          request.log.warn({ error: error instanceof Error ? error.message : error }, "Product could not be judged by its name");
        }
      }
    }

    if (product) {
      if (cacheable) {
        // The answer does not wait for the copy kept for next time.
        repo.saveProduct(product).catch((error: unknown) => request.log.warn({ error }, "Product could not be saved"));
      }
      return product;
    }

    const unknown: ProductResult = {
      gtin,
      verdict: "unknown",
      assurance: "unverified",
      definitive: false,
      reason: "No trustworthy product evidence was found. Scan the current ingredient label.",
      matchedIngredients: [],
      findings: [],
      classifierVersion: CLASSIFIER_VERSION,
      traces: [],
      revision: 1,
      evidence: [],
    };
    return unknown;
  });

  app.post<{
    Params: { gtin: string };
    Body: { ingredientsText?: string; market?: string; verifiedVeganClaim?: boolean };
  }>("/v1/products/:gtin/evidence", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
    const user = await authenticateRequest(request, verifyToken);
    if (!user) {
      return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to submit evidence." });
    }
    const gtin = normalizeGtin(request.params.gtin);
    if (!isValidGtin(gtin) || !request.body?.ingredientsText?.trim() || request.body.ingredientsText.length > MAX_INGREDIENTS) {
      return reply.code(400).send({ code: "INVALID_EVIDENCE", message: "GTIN and ingredients are required." });
    }

    // The sender's word that the pack says "vegan" is not proof: only the list counts.
    const analysis = classifyIngredients(request.body.ingredientsText, { assurance: "label_based" });
    const previous = await repo.getProduct(gtin);
    // Nor can one account clear a product: a known verdict only gets stricter.
    const kept = previous && STRICTNESS[analysis.verdict] < STRICTNESS[previous.verdict] ? previous : undefined;
    request.log.info({ gtin, userId: user.id, verdict: analysis.verdict, applied: !kept }, "Product evidence received");
    const capturedAt = new Date().toISOString();
    const evidence: Evidence = {
      id: randomUUID(),
      sourceType: "package_label",
      sourceName: "User-confirmed package label",
      capturedAt,
      market: request.body.market ?? "ES",
      reviewerId: "authenticated-user",
      ingredientsText: request.body.ingredientsText,
      traces: analysis.traces,
    };
    const product: ProductResult = {
      gtin,
      productName: previous?.productName,
      brand: previous?.brand,
      imageUrl: previous?.imageUrl,
      ingredientsImageUrl: previous?.ingredientsImageUrl,
      verdict: kept?.verdict ?? analysis.verdict,
      assurance: kept?.assurance ?? analysis.assurance,
      definitive: kept?.definitive ?? analysis.definitive,
      reason: kept?.reason ?? analysis.reason,
      matchedIngredients: kept?.matchedIngredients ?? analysis.matchedIngredients,
      findings: kept?.findings ?? analysis.findings,
      classifierVersion: analysis.classifierVersion,
      traces: analysis.traces,
      verifiedAt: capturedAt,
      revision: (previous?.revision ?? 0) + 1,
      evidence: [...(previous?.evidence ?? []), evidence],
    };
    await repo.saveProduct(product);
    return reply.code(201).send(product);
  });

  app.post<{
    Body: {
      ingredientsText?: string;
      verifiedVeganClaim?: boolean;
      verifiedVegetarianClaim?: boolean;
    };
  }>("/v1/ingredients/classify", async (request, reply) => {
    if (!request.body?.ingredientsText?.trim() || request.body.ingredientsText.length > MAX_INGREDIENTS) {
      return reply.code(400).send({
        code: "INGREDIENTS_REQUIRED",
        message: "Paste a readable ingredient list.",
      });
    }
    return classifyIngredients(request.body.ingredientsText, {
      assurance: "label_based",
      verifiedVeganClaim: request.body.verifiedVeganClaim,
      verifiedVegetarianClaim: request.body.verifiedVegetarianClaim,
    });
  });

  app.post("/v1/ingredients/extract", { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } }, async (request, reply) => {
    const upload = await request.file();
    if (!upload || !upload.mimetype.startsWith("image/")) {
      return reply.code(400).send({
        code: "IMAGE_REQUIRED",
        message: "Take or choose a photo of the ingredient label.",
      });
    }

    try {
      return await withTimeout(
        ingredientExtractor.extract({
          mimetype: upload.mimetype,
          buffer: await upload.toBuffer(),
        }),
        30_000,
        "Photo reading took too long. Type the ingredients manually.",
      );
    } catch (error) {
      return reply.code(503).send({
        code: "EXTRACTION_UNAVAILABLE",
        message: error instanceof Error ? error.message : "Could not read this photo.",
      });
    }
  });

  app.post<{ Params: { gtin: string } }>(
    "/v1/products/:gtin/ingredients/extract",
    { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const gtin = normalizeGtin(request.params.gtin);
      if (!isValidGtin(gtin)) {
        return reply.code(400).send({
          code: "INVALID_GTIN",
          message: "Invalid GTIN check digit.",
        });
      }

      let product = await repo.getProduct(gtin);
      if (!product?.ingredientsImageUrl) {
        product = await lookupOpenFoodFacts(gtin);
        if (!product) {
          product = await lookupOpenBeautyFacts(gtin);
        }
        if (product) await repo.saveProduct(product);
      }
      if (!product?.ingredientsImageUrl) {
        return reply.code(404).send({
          code: "INGREDIENT_IMAGE_MISSING",
          message: "No ingredient-label image was found for this product.",
        });
      }

      try {
        const url = new URL(product.ingredientsImageUrl);
        const isAllowedHost =
          url.hostname === "openfoodfacts.org" ||
          url.hostname.endsWith(".openfoodfacts.org") ||
          url.hostname === "openbeautyfacts.org" ||
          url.hostname.endsWith(".openbeautyfacts.org");
        if (url.protocol !== "https:" || !isAllowedHost) {
          throw new Error("The ingredient image source is not allowed.");
        }
        const imageResponse = await fetch(url, {
          headers: {
            "User-Agent":
              process.env.OFF_USER_AGENT ?? "VeganTools/0.1 (support@vegantools.org)",
          },
          signal: AbortSignal.timeout(8_000),
        });
        if (!imageResponse.ok) throw new Error("The ingredient image could not be downloaded.");
        const mimetype = imageResponse.headers.get("content-type")?.split(";")[0] ?? "";
        if (!mimetype.startsWith("image/")) {
          throw new Error("Open Food Facts returned an invalid ingredient image.");
        }
        const buffer = Buffer.from(await imageResponse.arrayBuffer());
        if (buffer.byteLength > 10 * 1024 * 1024) {
          throw new Error("The ingredient image is too large.");
        }
        return await withTimeout(
          ingredientExtractor.extract({ mimetype, buffer }),
          20_000,
          "Photo reading took too long. Type the ingredients manually.",
        );
      } catch (error) {
        return reply.code(503).send({
          code: "EXTRACTION_UNAVAILABLE",
          message: error instanceof Error ? error.message : "Could not read this photo.",
        });
      }
    },
  );
}
