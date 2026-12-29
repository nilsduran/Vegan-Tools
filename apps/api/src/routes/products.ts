/**
 * @file products.ts
 * @description API routes for product queries, Open Food Facts integration, OCR label extraction, and ingredient classification.
 * Supports barcode verification, people's corrections, and ingredient lists judged by Gemini Decision 2.
 */

import type { FastifyInstance } from "fastify";
import {
  correctProduct,
  CLASSIFIER_VERSION,
  uncheckedList,
  isValidGtin,
  normalizeGtin,
  productCorrectionRequestSchema,
  type ProductCorrection,
  type ProductResult,
} from "@vegan-tools/domain";
import { type CommunityEdits, createCommunityEdits, DAILY_EDIT_LIMIT } from "../community-edits.js";
import { type DishFeedbackPolisher, GeminiDishFeedbackPolisher } from "../dish-feedback-polisher.js";
import type { Repository } from "../store.js";
import { lookupOpenFoodFacts } from "../open-food-facts.js";
import { lookupOpenBeautyFacts } from "../open-beauty-facts.js";
import { lookupOpenProductsFacts } from "../open-products-facts.js";
import type { UniversalAnalyzer } from "../universal-analyzer.js";
import { applyNothingAnimal, applyResearch, firstRecords, isUnjudgedObject, needsResearch, pickPrimaryRecord, researchedList } from "../product-resolver.js";
import type { IngredientExtractor } from "../ingredient-extractor.js";
import { DailyLimitError } from "../gemini-budget.js";
import { judgeIngredients, type IngredientJudge } from "../ingredient-judge.js";
import { authenticateRequest, createTokenVerifier, type TokenVerifier } from "../auth.js";

const MAX_INGREDIENTS = 20_000;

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
  communityEdits?: CommunityEdits;
  dishFeedbackPolisher?: DishFeedbackPolisher;
  ingredientJudge?: IngredientJudge;
}

export async function productRoutes(app: FastifyInstance, options: ProductRoutesOptions) {
  const { repo, ingredientExtractor } = options;
  const verifyToken = options.verifyToken ?? createTokenVerifier();
  const communityEdits = options.communityEdits ?? createCommunityEdits();
  const dishFeedbackPolisher = options.dishFeedbackPolisher ?? new GeminiDishFeedbackPolisher();
  const ingredientJudge = options.ingredientJudge ?? judgeIngredients;

  // An unknown barcode costs a web search with Gemini.
  app.get<{ Params: { gtin: string }; Querystring: { language?: string } }>("/v1/products/:gtin", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request, reply) => {
    const gtin = normalizeGtin(request.params.gtin);
    if (!isValidGtin(gtin)) {
      return reply.code(400).send({ code: "INVALID_GTIN", message: "Invalid GTIN check digit." });
    }

    // What is kept is always what the sources said: a correction only goes on top of the answer.
    const answer = async (product: ProductResult) => {
      const edits = await communityEdits.current((error) => request.log.error({ error }, "Community edits could not be read"));
      const correction = edits.product(gtin);
      return correction ? correctProduct(product, correction) : product;
    };

    const cached = await repo.getProduct(gtin);
    if (cached?.classifierVersion === CLASSIFIER_VERSION) return answer(cached);

    // Cache only answers worth keeping: a failed judge or web search must be retried next time.
    let cacheable = true;
    const judge: IngredientJudge = async (text, judgeOptions) => {
      try {
        return await ingredientJudge(text, judgeOptions);
      } catch (error) {
        cacheable = false;
        request.log.warn({ error: error instanceof Error ? error.message : error }, "Ingredients could not be judged");
        return uncheckedList(text, judgeOptions?.assurance);
      }
    };

    // Every database is asked at once; the one that has the barcode answers (product-resolver.ts).
    const records = await firstRecords(
      [lookupOpenFoodFacts(gtin, judge), lookupOpenBeautyFacts(gtin, judge), lookupOpenProductsFacts(gtin)],
      (error) => request.log.warn({ error }, "Open Facts lookup failed"),
    );
    let product = pickPrimaryRecord(records);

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
        const list = researchedList(research);
        product = applyResearch(gtin, product, research, list ? await judge(list, { assurance: "unverified" }) : undefined);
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
      return answer(product);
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
    return answer(unknown);
  });

  app.post<{ Params: { gtin: string }; Body: unknown }>("/v1/products/:gtin/correction", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
    const user = await authenticateRequest(request, verifyToken);
    if (!user) {
      return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to correct a product for everyone." });
    }
    const gtin = normalizeGtin(request.params.gtin);
    if (!isValidGtin(gtin)) {
      return reply.code(400).send({ code: "INVALID_GTIN", message: "Invalid GTIN check digit." });
    }
    const parsed = productCorrectionRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "INVALID_CORRECTION", issues: parsed.error.issues });
    }

    const { verdict, rawNote } = parsed.data;
    const known = await repo.getProduct(gtin).catch(() => undefined);
    const { reason, reasonCa } = await dishFeedbackPolisher.polishDishFeedback({ dishName: known?.productName ?? gtin, verdict, rawNote });
    let saved: boolean;
    try {
      saved = await communityEdits.add({
        productCode: gtin,
        userId: user.id,
        changes: { verdict, reason, reasonCa },
        note: rawNote.trim().slice(0, 500) || undefined,
      });
    } catch (error) {
      request.log.error({ error, gtin }, "Product correction could not be saved");
      return reply.code(503).send({ code: "EDIT_NOT_SAVED", message: "Your change could not be saved. Please try again." });
    }
    if (!saved) {
      return reply.code(429).send({
        code: "DAILY_LIMIT",
        message: `You have reached the limit of ${DAILY_EDIT_LIMIT} changes a day. Please try again tomorrow.`,
      });
    }
    const correction: ProductCorrection = { verdict, reason, reasonCa, correctedAt: new Date().toISOString() };
    return reply.code(201).send({ correction });
  });

  app.post<{
    Body: {
      ingredientsText?: string;
      verifiedVeganClaim?: boolean;
      verifiedVegetarianClaim?: boolean;
    };
  }>("/v1/ingredients/classify", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    if (!request.body?.ingredientsText?.trim() || request.body.ingredientsText.length > MAX_INGREDIENTS) {
      return reply.code(400).send({
        code: "INGREDIENTS_REQUIRED",
        message: "Paste a readable ingredient list.",
      });
    }
    try {
      return await ingredientJudge(request.body.ingredientsText, {
        assurance: "label_based",
        verifiedVeganClaim: request.body.verifiedVeganClaim,
        verifiedVegetarianClaim: request.body.verifiedVegetarianClaim,
      });
    } catch (error) {
      request.log.warn({ error: error instanceof Error ? error.message : error }, "Ingredients could not be judged");
      return reply.code(503).send({
        code: "CHECK_UNAVAILABLE",
        message: error instanceof DailyLimitError ? error.message : uncheckedList("").reason,
      });
    }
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
        // Only the photo of the label is wanted: nothing is judged, so nothing is kept.
        const unjudged: IngredientJudge = async (text) => uncheckedList(text);
        product = await lookupOpenFoodFacts(gtin, unjudged);
        if (!product) {
          product = await lookupOpenBeautyFacts(gtin, unjudged);
        }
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
