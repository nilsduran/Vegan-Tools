/**
 * @file app.ts
 * @description Central Fastify application factory (`buildApp`).
 * Configures global middleware (CORS, multipart, Swagger documentation), dependency injection,
 * and mounts modular route controllers (location, recipes, products, reviews, restaurants, menus).
 */

import Fastify, { type FastifyError } from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { createTokenVerifier, type TokenVerifier } from "./auth.js";
import etag from "@fastify/etag";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { repository, type Repository } from "./store.js";
import type { MenuAnalyzer } from "./menu-analyzer.js";
import {
  GeminiIngredientExtractor,
  type IngredientExtractor,
} from "./ingredient-extractor.js";
import {
  WebsiteMenuDiscoverer,
  type MenuDiscoverer,
} from "./menu-discovery.js";
import {
  GoogleSearchRestaurantWebsiteFinder,
  type RestaurantWebsiteFinder,
} from "./restaurant-website-finder.js";
import { clientKey } from "./client-ip.js";
import {
  MemoryRestaurantMenuCache,
  type RestaurantMenuCache,
} from "./restaurant-menu-cache.js";
import {
  MemoryMenuSourceStore,
  type MenuSourceStore,
} from "./menu-source-store.js";
import {
  GeminiDishFeedbackPolisher,
  type DishFeedbackPolisher,
} from "./dish-feedback-polisher.js";
import {
  createRestaurantReviewStore,
  type RestaurantReviewStore,
} from "./restaurant-review-store.js";
import {
  createRestaurantVisitStore,
  type RestaurantVisitStore,
} from "./restaurant-visit-store.js";

// Domain route modules
import { locationRoutes } from "./routes/location.js";
import { recipeRoutes } from "./routes/recipes.js";
import { productRoutes } from "./routes/products.js";
import type { IngredientJudge } from "./ingredient-judge.js";
import { reviewRoutes } from "./routes/reviews.js";
import { restaurantRoutes } from "./routes/restaurants.js";
import { menuRoutes } from "./routes/menus.js";
import { visitRoutes } from "./routes/visits.js";
import { accountRoutes, type AuthUserDeleter } from "./routes/account.js";
import { usageCounters } from "./usage-counters.js";
import { scanRoutes } from "./routes/scan.js";
import { KnownRestaurants } from "./known-restaurants.js";
import type { PlacesIndex } from "./places-index.js";
import { createCommunityEdits, type CommunityEdits } from "./community-edits.js";
import { createDishReportStore, type DishReportStore } from "./dish-reports.js";
import { GeminiUniversalAnalyzer, type UniversalAnalyzer } from "./universal-analyzer.js";
import { StepMenuAnalyzer } from "./step-menu-analyzer.js";

// Re-export routes and helpers for external consumers & tests
export * from "./routes/location.js";
export * from "./routes/recipes.js";
export * from "./routes/products.js";
export * from "./routes/reviews.js";
export * from "./routes/restaurants.js";
export * from "./routes/menus.js";
export * from "./routes/visits.js";
export * from "./restaurant-visit-store.js";

export interface AppDependencies {
  repo?: Repository;
  menuAnalyzer?: MenuAnalyzer;
  ingredientExtractor?: IngredientExtractor;
  menuDiscoverer?: MenuDiscoverer;
  restaurantWebsiteFinder?: RestaurantWebsiteFinder;
  restaurantMenuCache?: RestaurantMenuCache;
  menuSourceStore?: MenuSourceStore;
  dishFeedbackPolisher?: DishFeedbackPolisher;
  reviewStore?: RestaurantReviewStore;
  visitStore?: RestaurantVisitStore;
  communityEdits?: CommunityEdits;
  dishReports?: DishReportStore;
  deleteAuthUser?: AuthUserDeleter;
  universalAnalyzer?: UniversalAnalyzer;
  ingredientJudge?: IngredientJudge;
  placesIndex?: PlacesIndex;
  disableRateLimit?: boolean;
  rateLimitMax?: number;
  /** Overrides bearer-token verification (tests). Defaults to Supabase Auth. */
  verifyToken?: TokenVerifier;
}

export async function buildApp(
  depsOrRepo?: AppDependencies | Repository,
  menuAnalyzerArg?: MenuAnalyzer,
  ingredientExtractorArg?: IngredientExtractor,
  menuDiscovererArg?: MenuDiscoverer,
  restaurantWebsiteFinderArg?: RestaurantWebsiteFinder,
  restaurantMenuCacheArg?: RestaurantMenuCache,
  menuSourceStoreArg?: MenuSourceStore,
  dishFeedbackPolisherArg?: DishFeedbackPolisher,
  restaurantReviewStoreArg?: RestaurantReviewStore,
  restaurantVisitStoreArg?: RestaurantVisitStore,
) {
  // Check if first argument is an AppDependencies object or a Repository instance
  const isDepsObject =
    depsOrRepo &&
    typeof depsOrRepo === "object" &&
    !("createMenu" in depsOrRepo);

  const deps: AppDependencies = isDepsObject
    ? (depsOrRepo as AppDependencies)
    : {
        repo: depsOrRepo as Repository | undefined,
        menuAnalyzer: menuAnalyzerArg,
        ingredientExtractor: ingredientExtractorArg,
        menuDiscoverer: menuDiscovererArg,
        restaurantWebsiteFinder: restaurantWebsiteFinderArg,
        restaurantMenuCache: restaurantMenuCacheArg,
        menuSourceStore: menuSourceStoreArg,
        dishFeedbackPolisher: dishFeedbackPolisherArg,
        reviewStore: restaurantReviewStoreArg,
        visitStore: restaurantVisitStoreArg,
      };

  const repo = deps.repo ?? repository;
  const menuAnalyzer = deps.menuAnalyzer ?? new StepMenuAnalyzer();
  const ingredientExtractor = deps.ingredientExtractor ?? new GeminiIngredientExtractor();
  const menuDiscoverer = deps.menuDiscoverer ?? new WebsiteMenuDiscoverer();
  const restaurantWebsiteFinder = deps.restaurantWebsiteFinder ?? new GoogleSearchRestaurantWebsiteFinder();
  const restaurantMenuCache = deps.restaurantMenuCache ?? new MemoryRestaurantMenuCache();
  const menuSourceStore = deps.menuSourceStore ?? new MemoryMenuSourceStore();
  const dishFeedbackPolisher = deps.dishFeedbackPolisher ?? new GeminiDishFeedbackPolisher();
  const reviewStore = deps.reviewStore ?? createRestaurantReviewStore();
  const visitStore = deps.visitStore ?? createRestaurantVisitStore();
  const communityEdits = deps.communityEdits ?? createCommunityEdits();
  const dishReports = deps.dishReports ?? createDishReportStore();
  const verifyToken = deps.verifyToken ?? createTokenVerifier();
  const universalAnalyzer = deps.universalAnalyzer ?? new GeminiUniversalAnalyzer();

  const app = Fastify({
    // The default log has the whole address and the IP: the coordinates and words of each search, next to who made it.
    logger: { serializers: { req: (request) => ({ method: request.method, url: request.url?.split("?")[0] }) } },
    bodyLimit: 15 * 1024 * 1024,
    requestIdHeader: "x-request-id",
  });

  app.addHook("onSend", async (request, reply) => {
    reply.header("x-request-id", request.id);
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "strict-origin-when-cross-origin");
    reply.header("strict-transport-security", "max-age=31536000; includeSubDomains");
  });

  // What the server answers about restaurants, so it can later tell their websites apart.
  const knownRestaurants = new KnownRestaurants();
  app.addHook("preSerialization", async (request, reply, payload) => {
    if (request.method === "GET" && reply.statusCode === 200 && request.routeOptions.url?.startsWith("/v1/restaurants")) {
      knownRestaurants.learn(payload);
    }
    return payload;
  });

  // Aggregate counts per route template ("/v1/menus/:id"), never the real URL.
  app.addHook("onResponse", async (request, reply) => {
    const route = request.routeOptions.url;
    if (!route || !route.startsWith("/v1/")) return;
    const outcome = reply.statusCode >= 500 ? "error" : reply.statusCode >= 400 ? "rejected" : "ok";
    usageCounters.increment(`route.${request.method} ${route}.${outcome}`);
  });
  app.addHook("onClose", async () => {
    await usageCounters.flush();
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const statusCode = error.statusCode && error.statusCode >= 400 && error.statusCode < 500
      ? error.statusCode
      : 500;
    request.log.error({ err: error, requestId: request.id, statusCode }, "API request failed");
    return reply.code(statusCode).send({
      code: statusCode === 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR",
      error:
        statusCode === 429
          ? "Too Many Requests"
          : statusCode === 500
            ? "Internal Server Error"
            : "Bad Request",
      message: statusCode === 500 ? "Internal server error." : error.message,
      statusCode,
      requestId: request.id,
    });
  });

  app.setNotFoundHandler((request, reply) => {
    request.log.warn({ requestId: request.id }, "API route not found");
    return reply.code(404).send({
      code: "NOT_FOUND",
      message: "Route not found.",
      requestId: request.id,
    });
  });

  const normalizeCorsOrigin = (origin: string) =>
    origin.trim().replace(/^['"]|['"]$/g, "").replace(/\/+$/, "");
  const configuredOrigins = process.env.WEB_ORIGIN
    ?.split(",")
    .map(normalizeCorsOrigin)
    .filter(Boolean) ?? [];
  const productionWebOrigins = [
    "https://vegantools.org",
    "https://www.vegantools.org",
    "https://vegan-tools.onrender.com",
  ];
  const allowedOrigins = new Set([...configuredOrigins, ...productionWebOrigins]);
  const loopbackOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;
  const privateLanOrigin =
    /^https?:\/\/(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?::\d+)?$/;

  await app.register(cors, {
    // What the routes use. Left out, the plugin allows only GET, HEAD and POST, and browsers block the rest.
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalizedOrigin = normalizeCorsOrigin(origin);
      const isAllowed =
        allowedOrigins.has(normalizedOrigin) ||
        loopbackOrigin.test(normalizedOrigin) ||
        privateLanOrigin.test(normalizedOrigin);
      callback(null, isAllowed);
    },
  });

  // ── Rate limiting ─────────────────────────────────────────────────────
  // Global default: 100 requests per minute per IP.
  // AI-heavy routes get stricter per-route overrides (registered below)
  // to prevent cost abuse on Gemini / Geoapify.
  // Rate limiting applies strictly in production; disabled in dev and tests.
  const isProduction = process.env.NODE_ENV === "production";
  const disableRateLimit = deps.disableRateLimit ?? !isProduction;

  if (!disableRateLimit) {
    await app.register(rateLimit, {
      max: deps.rateLimitMax ?? 100,
      timeWindow: "1 minute",
      keyGenerator: clientKey,
      allowList: (req) => {
        const url = req.url ?? "";
        return url === "/health" || url.startsWith("/docs");
      },
      addHeadersOnExceeding: { "x-ratelimit-limit": true, "x-ratelimit-remaining": true, "x-ratelimit-reset": true },
      addHeaders: { "x-ratelimit-limit": true, "x-ratelimit-remaining": true, "x-ratelimit-reset": true, "retry-after": true },
    });
  }

  // ── HTTP ETag & 304 Cache ─────────────────────────────────────────────
  // Fast fnv1a non-cryptographic hashing to emit ETags and reply 304 Not Modified
  // with zero body transfer when client cache is warm.
  await app.register(etag);

  await app.register(multipart, {
    limits: { files: 8, fileSize: 10 * 1024 * 1024 },
  });

  await app.register(swagger, {
    openapi: {
      info: { title: "Vegan Tools API", version: "0.1.0" },
    },
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  app.get("/", async () => ({
    name: "Vegan Tools API",
    status: "ok",
    health: "/health",
  }));

  app.get("/health", async (_request, reply) => {
    return reply
      .type("text/plain; charset=utf-8")
      .header("Cache-Control", "no-store")
      .send("ok");
  });

  // Asked twice a day by scripts/smoke-api.mjs. The API can answer well while nothing is being saved.
  app.get("/health/writes", async (_request, reply) => {
    const health = await usageCounters.checkWrites();
    return reply.code(health.ok ? 200 : 503).header("Cache-Control", "no-store").send(health);
  });

  // RFC 9116 — Security vulnerability disclosure
  app.get("/.well-known/security.txt", async (_request, reply) => {
    return reply
      .type("text/plain; charset=utf-8")
      .header("Cache-Control", "public, max-age=86400")
      .send(
        [
          "# Vegan Tools Security Policy",
          "# https://securitytxt.org/ — RFC 9116",
          "",
          "Contact: mailto:nils@vegantools.org",
          "Preferred-Languages: ca, en, es",
          "Canonical: https://vegan-tools-api.onrender.com/.well-known/security.txt",
          "Expires: 2027-10-01T00:00:00.000Z",
          "",
        ].join("\n"),
      );
  });

  // Register modular route plugins
  await locationRoutes(app);
  await recipeRoutes(app);
  await productRoutes(app, { repo, ingredientExtractor, verifyToken, universalAnalyzer, communityEdits, dishFeedbackPolisher, ingredientJudge: deps.ingredientJudge });
  await scanRoutes(app, { analyzer: universalAnalyzer });
  await reviewRoutes(app, { reviewStore, verifyToken, likedDishes: (restaurantId) => visitStore.getRestaurantLikedDishes(restaurantId) });
  await restaurantRoutes(app, { restaurantWebsiteFinder, restaurantMenuCache, verifyToken, knownRestaurants, communityEdits, placesIndex: deps.placesIndex });
  await menuRoutes(app, {
    repo,
    menuAnalyzer,
    menuDiscoverer,
    restaurantWebsiteFinder,
    restaurantMenuCache,
    menuSourceStore,
    dishFeedbackPolisher,
    verifyToken,
    knownRestaurants,
    communityEdits,
    dishReports,
  });
  await visitRoutes(app, { visitStore, verifyToken });
  await accountRoutes(app, { reviewStore, visitStore, communityEdits, verifyToken, deleteAuthUser: deps.deleteAuthUser });

  return app;
}
