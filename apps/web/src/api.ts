/**
 * @file api.ts
 * @description Frontend HTTP client for the Vegan Tools backend API.
 * Encapsulates endpoints for product lookups, OCR extractions, menu parsing, restaurant searches,
 * and community review transactions with runtime Zod response validation and offline fallbacks.
 */

import {
  ingredientAnalysisSchema,
  menuDraftSchema,
  productCorrectionSchema,
  productResultSchema,
  recipeAnalysisSchema,
  restaurantCandidateSchema,
  restaurantReviewSchema,
  restaurantReviewStatsSchema,
  restaurantVisitLogSchema,
  saveVisitLogInputSchema,
  type CreateReviewRequest,
  type IngredientAnalysis,
  type MenuDraft,
  type MenuPatch,
  type ProductCorrection,
  type ProductResult,
  type RecipeAnalysis,
  type AddRestaurantRequest,
  type RestaurantCandidate,
  type RestaurantEditRequest,
  type RestaurantReview,
  type RestaurantReviewStats,
  type RestaurantVisitLog,
  type SaveVisitLogInput,
  classifyLabel,
  labelReadingSchema,
  veganizeRecipe as veganizeRecipeLocally,
  brandEthicsSchema,
  universalScanResultSchema,
  type BrandEthics,
  type LabelReading,
  type UniversalScanResult,
} from "@vegan-tools/domain";
import { MENU_PHOTO_SIDE, SCAN_PHOTO_SIDE, shrinkPhoto } from "./utils/shrinkPhoto";

const isLocalhost =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname.startsWith("192.168."));

const API_URL =
  import.meta.env.DEV && isLocalhost
    ? `${window.location.protocol}//${window.location.hostname}:3001`
    : (import.meta.env.VITE_API_URL ??
       (typeof window !== "undefined"
         ? `${window.location.protocol}//${window.location.hostname}:3001`
         : "http://localhost:3001"));

export function resolveApiUrl(path: string) {
  return /^https?:\/\//i.test(path) ? path : `${API_URL}${path}`;
}

export function sourcePdfPageUrl(path: string, page: number) {
  return `${resolveApiUrl(path).split("#")[0]}#page=${page}&zoom=page-width`;
}

function normalizeMenuError(menu: MenuDraft): MenuDraft {
  if (menu.error && /503|unavailable|high demand|overload/i.test(menu.error)) {
    return {
      ...menu,
      error: "The menu reader is temporarily busy. Please try again in a moment.",
    };
  }
  return menu;
}

/** The browser keeps some answers for a minute. After saving something they are asked for again. */
let skipBrowserCacheUntil = 0;

function forgetCachedRestaurants() {
  clientSearchCache.clear();
  skipBrowserCacheUntil = Date.now() + 2 * 60_000;
}

let authToken: string | null = null;

/** The signed-in account's token (set by AuthProvider), sent with every request. */
export function setAuthToken(token: string | null) {
  authToken = token;
}

async function checkedFetch(input: string, init?: RequestInit): Promise<Response> {
  // Only on writes: on a GET it would add a preflight round trip for nothing.
  if (authToken && init?.method && init.method !== "GET") {
    init = { ...init, headers: { Authorization: `Bearer ${authToken}`, ...(init?.headers as Record<string, string> | undefined) } };
  }
  if (Date.now() < skipBrowserCacheUntil && !init?.method) init = { ...init, cache: "reload" };
  let response: Response;
  const url = `${API_URL}${input}`;
  try {
    response = await fetch(url, init);
  } catch (error) {
    const details = error instanceof Error
      ? `${error.name}: ${error.message}`
      : String(error);
    throw new Error(
      `Could not reach the Vegan Tools API at ${API_URL}. Failed request: ${url}. Browser error: ${details}.`,
    );
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { code?: string; message?: string };
    if (response.status === 404 && body.message?.startsWith("Route ")) {
      throw new Error(
        "The API server is out of date. Restart it and try again; this is not a missing-secret error.",
      );
    }
    throw Object.assign(new Error(body.message ?? `Request failed (${response.status})`), { code: body.code });
  }
  return response;
}

/** With the language, the API can start checking a cosmetic's brand while it looks for the product. */
export async function getProduct(gtin: string, language?: "ca" | "en"): Promise<ProductResult> {
  const query = language ? `?language=${language}` : "";
  const response = await checkedFetch(`/v1/products/${encodeURIComponent(gtin)}${query}`);
  return productResultSchema.parse(await response.json());
}

/** Corrects what everyone sees when they scan this barcode. */
export async function correctProductVerdict(gtin: string, correction: { verdict: string; rawNote: string }): Promise<ProductCorrection> {
  const response = await checkedFetch(`/v1/products/${encodeURIComponent(gtin)}/correction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(correction),
  });
  return productCorrectionSchema.parse((await response.json()).correction);
}

export async function classifyIngredientList({ text, reading }: {
  text: string;
  /** What was understood of the photo the text comes from, if any. */
  reading?: LabelReading;
}): Promise<IngredientAnalysis> {
  // A list read from a photo already says what is animal. A typed one is judged by the server.
  if (reading) return ingredientAnalysisSchema.parse(classifyLabel(text, reading));
  const response = await checkedFetch("/v1/ingredients/classify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ingredientsText: text }),
  });
  return ingredientAnalysisSchema.parse(await response.json());
}

export async function veganizeRecipe(
  recipeText: string,
  selections: Record<string, string> = {},
): Promise<RecipeAnalysis> {
  return recipeAnalysisSchema.parse(veganizeRecipeLocally(recipeText, selections));
}

/** Universal scanner: what a photo shows and whether it involves animals. */
export async function analyzeScanPhoto(image: File, language: "ca" | "en"): Promise<UniversalScanResult> {
  const body = new FormData();
  body.append("image", await shrinkPhoto(image, SCAN_PHOTO_SIDE));
  const response = await checkedFetch(`/v1/scan/photo?language=${language}`, { method: "POST", body });
  return universalScanResultSchema.parse(await response.json());
}

/** Universal scanner: what an unknown scanned link is. */
export async function analyzeScanUrl(url: string, language: "ca" | "en"): Promise<UniversalScanResult> {
  const response = await checkedFetch("/v1/scan/url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, language }),
  });
  return universalScanResultSchema.parse(await response.json());
}

/** Whether a cosmetics brand tests on animals (automatic web search with sources). */
export async function getBrandEthics(brand: string, language: "ca" | "en"): Promise<BrandEthics> {
  const response = await checkedFetch(
    `/v1/brands/cruelty-free?name=${encodeURIComponent(brand)}&language=${language}`,
    // The API gives up after ~45 s; the verdict must never wait longer than this.
    { signal: AbortSignal.timeout(60_000) },
  );
  return brandEthicsSchema.parse(await response.json());
}

export async function extractIngredientText(image: File): Promise<string> {
  const body = new FormData();
  body.append("image", await shrinkPhoto(image, SCAN_PHOTO_SIDE));
  const response = await checkedFetch("/v1/ingredients/extract", {
    method: "POST",
    body,
  });
  const payload = (await response.json()) as { ingredientsText?: unknown };
  if (typeof payload.ingredientsText !== "string") {
    throw new Error("The photo did not return editable ingredient text.");
  }
  return payload.ingredientsText;
}

export async function extractProductIngredientText(gtin: string): Promise<{ text: string; reading?: LabelReading }> {
  const response = await checkedFetch(
    `/v1/products/${encodeURIComponent(gtin)}/ingredients/extract`,
    { method: "POST" },
  );
  const payload = (await response.json()) as { ingredientsText?: unknown; labelReading?: unknown };
  if (typeof payload.ingredientsText !== "string") {
    throw new Error("The product photo did not return editable ingredient text.");
  }
  return { text: payload.ingredientsText, reading: labelReadingSchema.optional().parse(payload.labelReading) };
}

/** Adds the menu's files; photos are made smaller one by one, to keep a phone's memory in check. */
async function appendMenuFiles(body: FormData, files: File[]) {
  for (const file of files) body.append("files", await shrinkPhoto(file, MENU_PHOTO_SIDE));
}

export async function createMenuAnalysis(files: File[]): Promise<MenuDraft> {
  const body = new FormData();
  await appendMenuFiles(body, files);
  const response = await checkedFetch("/v1/menus/analyses", { method: "POST", body });
  return menuDraftSchema.parse(await response.json());
}

const clientSearchCache = new Map<string, { data: RestaurantCandidate[]; expiresAt: number }>();

export function clearRestaurantSearchCache() {
  clientSearchCache.clear();
}

export async function searchRestaurants(
  query: string,
  options: {
    autocomplete?: boolean;
    sessionToken?: string;
    near?: string;
    latitude?: number;
    longitude?: number;
    radius?: number;
    bbox?: [number, number, number, number] | string;
    location?: { latitude: number; longitude: number };
    signal?: AbortSignal;
  } = {},
): Promise<RestaurantCandidate[]> {
  const params = new URLSearchParams({ q: query });
  if (options.autocomplete) params.set("autocomplete", "true");
  if (options.sessionToken) params.set("sessionToken", options.sessionToken);
  if (options.near?.trim()) params.set("near", options.near.trim());
  const lat = options.latitude ?? options.location?.latitude;
  const lng = options.longitude ?? options.location?.longitude;
  if (typeof lat === "number" && typeof lng === "number") {
    params.set("latitude", lat.toFixed(5));
    params.set("longitude", lng.toFixed(5));
  }
  if (typeof options.radius === "number" && Number.isFinite(options.radius)) {
    params.set("radius", String(Math.round(options.radius / 250) * 250));
  }
  if (options.bbox) {
    const bboxStr = Array.isArray(options.bbox)
      ? options.bbox.map((b) => b.toFixed(6)).join(",")
      : options.bbox;
    params.set("bbox", bboxStr);
  }

  const cacheKey = params.toString();
  const cached = clientSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const response = await checkedFetch(
    `/v1/restaurants/search?${params}`,
    { signal: options.signal },
  );
  const data = restaurantCandidateSchema.array().parse(await response.json());

  // Bounded cache with 5 minutes TTL
  if (clientSearchCache.size > 100) {
    const oldestKey = clientSearchCache.keys().next().value;
    if (oldestKey) clientSearchCache.delete(oldestKey);
  }
  clientSearchCache.set(cacheKey, {
    data,
    expiresAt: Date.now() + 5 * 60_000,
  });

  return data;
}

/** `onClosed` tells a venue that has permanently closed from one that was not found: both give null. */
export async function getRestaurantById(id: string, onClosed?: () => void): Promise<RestaurantCandidate | null> {
  if (!id) return null;
  try {
    const response = await checkedFetch(`/v1/restaurants/${encodeURIComponent(id)}`);
    return restaurantCandidateSchema.parse(await response.json());
  } catch (error) {
    if ((error as { code?: string }).code === "RESTAURANT_CLOSED") onClosed?.();
    return null;
  }
}

export async function getRestaurantMenu(id: string, justChanged = false): Promise<MenuDraft | null> {
  if (!id) return null;
  try {
    // Without the browser's copy, right after the menu may have changed.
    const response = await checkedFetch(`/v1/restaurants/${encodeURIComponent(id)}/menu`, justChanged ? { cache: "reload" } : undefined);
    return menuDraftSchema.parse(await response.json());
  } catch {
    return null;
  }
}

/** `reading`: the website has something else, and the draft is what is being read from it now. */
export type MenuRefresh = { outcome: "unchanged" } | { outcome: "recent" } | { outcome: "reading"; draft: MenuDraft };

export async function refreshRestaurantMenu(id: string): Promise<MenuRefresh> {
  const response = await checkedFetch(`/v1/restaurants/${encodeURIComponent(id)}/menu/refresh`, { method: "POST" });
  const answer = (await response.json()) as { outcome: "unchanged" | "recent" | "reading"; draft?: unknown };
  return answer.outcome === "reading"
    ? { outcome: "reading", draft: menuDraftSchema.parse(answer.draft) }
    : ({ outcome: answer.outcome } as MenuRefresh);
}

export async function resolveRestaurant(
  restaurant: RestaurantCandidate,
): Promise<RestaurantCandidate> {
  const response = await checkedFetch("/v1/restaurants/resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(restaurant),
  });
  return restaurantCandidateSchema.parse(await response.json());
}

export async function createRestaurantMenuAnalysis(
  files: File[],
  restaurant?: RestaurantCandidate,
): Promise<MenuDraft> {
  const body = new FormData();
  await appendMenuFiles(body, files);
  if (restaurant) {
    body.append("restaurant", JSON.stringify(restaurant));
    body.append("restaurantName", restaurant.name);
    if (restaurant.websiteUrl) body.append("sourceUrl", restaurant.websiteUrl);
  }
  const response = await checkedFetch("/v1/menus/analyses", { method: "POST", body });
  return menuDraftSchema.parse(await response.json());
}

export async function discoverRestaurantMenu(
  restaurant: RestaurantCandidate,
  websiteUrl: string,
): Promise<MenuDraft> {
  const response = await checkedFetch("/v1/menus/discover", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      restaurant,
      restaurantName: restaurant.name,
      websiteUrl,
    }),
  });
  return menuDraftSchema.parse(await response.json());
}

/** Adds a restaurant for everyone. Throws, with the reason, when it was not saved. */
export async function createCustomRestaurant(data: AddRestaurantRequest): Promise<RestaurantCandidate> {
  const response = await checkedFetch("/v1/restaurants/custom", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  forgetCachedRestaurants();
  return restaurantCandidateSchema.parse(await response.json());
}

/** `restaurant` is whose menu it is, when that is known: without it, the API goes by the link alone. */
export async function discoverMenuByUrl(
  websiteUrl: string,
  restaurant?: Pick<RestaurantCandidate, "id" | "name">,
): Promise<MenuDraft> {
  const response = await checkedFetch("/v1/menus/discover", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      websiteUrl,
      restaurantId: restaurant?.id,
      restaurantName: restaurant?.name || "",
    }),
  });
  return menuDraftSchema.parse(await response.json());
}

/** While a menu is being read, the API answers as soon as it has more than `seen` dishes. */
export async function getMenuDraft(id: string, token: string, seen = 0): Promise<MenuDraft> {
  const response = await checkedFetch(
    `/v1/menus/analyses/${id}?token=${encodeURIComponent(token)}&seen=${seen}`,
  );
  return normalizeMenuError(menuDraftSchema.parse(await response.json()));
}

export async function updateMenuDraft(
  id: string,
  token: string,
  patch: MenuPatch,
): Promise<MenuDraft> {
  const response = await checkedFetch(
    `/v1/menus/analyses/${id}?token=${encodeURIComponent(token)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
  );
  return menuDraftSchema.parse(await response.json());
}

export async function publishMenu(id: string, token: string): Promise<MenuDraft> {
  const response = await checkedFetch(
    `/v1/menus/${id}/publish?token=${encodeURIComponent(token)}`,
    { method: "POST" },
  );
  return menuDraftSchema.parse(await response.json());
}

export async function reanalyzeMenuDraft(
  id: string,
  token?: string,
  options?: { highAccuracy?: boolean },
): Promise<MenuDraft> {
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  if (options?.highAccuracy !== false) params.set("highAccuracy", "true");
  const query = params.toString() ? `?${params.toString()}` : "";
  const response = await checkedFetch(`/v1/menus/${id}/reanalyze${query}`, {
    method: "POST",
  });
  return normalizeMenuError(menuDraftSchema.parse(await response.json()));
}

export async function getPublicMenu(slug: string): Promise<MenuDraft> {
  const response = await checkedFetch(`/v1/public/menus/${encodeURIComponent(slug)}`);
  return menuDraftSchema.parse({
    ...(await response.json()),
    editToken: "public",
  });
}

export async function submitDishFeedback(
  menuId: string,
  dishId: string,
  feedback: {
    verdict: string;
    rawNote: string;
    targetModification?: "vegan" | "vegetarian";
    /** Whose menu it is, to correct the one everyone sees. */
    restaurantId?: string;
  },
  token?: string,
): Promise<{ menu: MenuDraft; updatedDish: any; shared: boolean }> {
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  const response = await checkedFetch(
    `/v1/menus/${encodeURIComponent(menuId)}/dishes/${encodeURIComponent(dishId)}/feedback${query}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(feedback),
    },
  );
  const data = await response.json();
  if (data.shared) forgetCachedRestaurants();
  return {
    menu: menuDraftSchema.parse(data.menu),
    updatedDish: data.updatedDish,
    shared: Boolean(data.shared),
  };
}

/** Says that a dish is wrongly classified. No account needed; it does not change the menu. */
export async function reportDish(
  menuId: string,
  dishId: string,
  report: { verdict: string; note: string; restaurantId?: string },
  token?: string,
): Promise<void> {
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  await checkedFetch(`/v1/menus/${encodeURIComponent(menuId)}/dishes/${encodeURIComponent(dishId)}/report${query}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report),
  });
}

export async function updateRestaurantNotes(
  menuId: string,
  rawNotes: string,
  token?: string,
): Promise<MenuDraft> {
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  const response = await checkedFetch(
    `/v1/menus/${encodeURIComponent(menuId)}/notes${query}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawNotes }),
    },
  );
  return menuDraftSchema.parse(await response.json());
}

export async function getApproximateLocation(): Promise<{
  latitude: number;
  longitude: number;
  city?: string;
  country?: string;
}> {
  const response = await checkedFetch("/v1/location/approximate");
  return response.json();
}

export async function getCuratedRestaurants(coords?: {
  latitude: number;
  longitude: number;
}): Promise<RestaurantCandidate[]> {
  const query = coords
    ? `?latitude=${coords.latitude}&longitude=${coords.longitude}`
    : "";
  const response = await checkedFetch(`/v1/restaurants/curated${query}`);
  const data = await response.json();
  return Array.isArray(data)
    ? data.map((item) => restaurantCandidateSchema.parse(item))
    : [];
}

/** The catalogue's restaurants that people have corrected: the app carries them as they were when it was built. */
export async function getCuratedChanges(): Promise<{ closed: string[]; restaurants: RestaurantCandidate[] }> {
  const response = await checkedFetch("/v1/restaurants/curated/changes");
  const { closed, restaurants } = (await response.json()) as { closed: string[]; restaurants: unknown };
  return { closed, restaurants: restaurantCandidateSchema.array().parse(restaurants) };
}

export async function getRestaurantReviews(restaurantId: string): Promise<{
  reviews: RestaurantReview[];
  stats: RestaurantReviewStats;
}> {
  const response = await checkedFetch(
    `/v1/restaurants/${encodeURIComponent(restaurantId)}/reviews`,
  );
  const json = (await response.json()) as {
    reviews: unknown[];
    stats: unknown;
  };
  return {
    reviews: Array.isArray(json.reviews)
      ? json.reviews.map((r) => restaurantReviewSchema.parse(r))
      : [],
    stats: restaurantReviewStatsSchema.parse(json.stats),
  };
}

export async function submitRestaurantReview(
  restaurantId: string,
  review: CreateReviewRequest,
  token: string,
): Promise<{
  review: RestaurantReview;
  stats: RestaurantReviewStats;
}> {
  const response = await checkedFetch(
    `/v1/restaurants/${encodeURIComponent(restaurantId)}/reviews`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(review),
    },
  );
  const json = (await response.json()) as {
    review: unknown;
    stats: unknown;
  };
  return {
    review: restaurantReviewSchema.parse(json.review),
    stats: restaurantReviewStatsSchema.parse(json.stats),
  };
}

export async function deleteRestaurantReview(
  restaurantId: string,
  token: string,
): Promise<{
  deleted: boolean;
  stats: RestaurantReviewStats;
}> {
  const response = await checkedFetch(
    `/v1/restaurants/${encodeURIComponent(restaurantId)}/reviews`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const json = (await response.json()) as {
    deleted: boolean;
    stats: unknown;
  };
  return {
    deleted: Boolean(json.deleted),
    stats: restaurantReviewStatsSchema.parse(json.stats),
  };
}

export interface AccountExport {
  exportedAt: string;
  reviews: RestaurantReview[];
  visits: RestaurantVisitLog[];
  top4: RestaurantCandidate[];
}

/** Everything the server holds about the signed-in user (GDPR portability). */
export async function exportAccountApi(token: string): Promise<AccountExport> {
  const response = await checkedFetch("/v1/users/me/export", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await response.json()) as AccountExport;
}

/** Permanently deletes the signed-in user's reviews, diary, Top 4 and account. */
export async function deleteAccountApi(token: string): Promise<void> {
  await checkedFetch("/v1/users/me", {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function getUserReviews(token: string): Promise<RestaurantReview[]> {
  const response = await checkedFetch("/v1/users/me/reviews", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const json = (await response.json()) as { reviews: unknown[] };
  if (!Array.isArray(json.reviews)) return [];
  return json.reviews.flatMap((r) => {
    const parsed = restaurantReviewSchema.safeParse(r);
    return parsed.success ? [parsed.data] : [];
  });
}

export async function fetchUserVisits(userId: string, token: string): Promise<RestaurantVisitLog[]> {
  try {
    const response = await checkedFetch(`/v1/users/${encodeURIComponent(userId)}/visits`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await response.json()) as { visits: unknown[] };
    if (!Array.isArray(json.visits)) return [];
    return json.visits.flatMap((v) => {
      const parsed = restaurantVisitLogSchema.safeParse(v);
      return parsed.success ? [parsed.data] : [];
    });
  } catch (error) {
    console.warn("Failed to fetch user visits from cloud:", error);
    return [];
  }
}

export async function saveUserVisitApi(
  visit: SaveVisitLogInput,
  token: string,
): Promise<RestaurantVisitLog> {
  const response = await checkedFetch(
    `/v1/users/${encodeURIComponent(visit.userId || "")}/visits`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(visit),
    },
  );
  const json = (await response.json()) as { visit: unknown };
  return restaurantVisitLogSchema.parse(json.visit);
}

export async function deleteUserVisitApi(
  visitId: string,
  userId: string,
  token: string,
): Promise<boolean> {
  const response = await checkedFetch(
    `/v1/users/${encodeURIComponent(userId)}/visits/${encodeURIComponent(visitId)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
  const json = (await response.json()) as { ok?: boolean; success?: boolean };
  return Boolean(json.ok || json.success);
}

export async function fetchUserTop4(userId: string): Promise<RestaurantCandidate[]> {
  try {
    const response = await checkedFetch(`/v1/users/${encodeURIComponent(userId)}/top4`, {
      method: "GET",
    });
    const json = (await response.json()) as { restaurants: unknown[] };
    if (!Array.isArray(json.restaurants)) return [];
    return json.restaurants.flatMap((r) => {
      const parsed = restaurantCandidateSchema.safeParse(r);
      return parsed.success ? [parsed.data] : [];
    });
  } catch (error) {
    console.warn("Failed to fetch user top 4 from cloud:", error);
    return [];
  }
}

export async function saveUserTop4Api(
  userId: string,
  restaurants: RestaurantCandidate[],
  token: string,
): Promise<RestaurantCandidate[]> {
  const response = await checkedFetch(`/v1/users/${encodeURIComponent(userId)}/top4`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ restaurants: restaurants.slice(0, 4) }),
  });
  const json = (await response.json()) as { restaurants: unknown[] };
  if (!Array.isArray(json.restaurants)) return [];
  return json.restaurants.flatMap((r) => {
    const parsed = restaurantCandidateSchema.safeParse(r);
    return parsed.success ? [parsed.data] : [];
  });
}



/** Corrects a restaurant for everyone. Throws, with the reason, when it was not saved. */
export async function submitRestaurantEdit(
  restaurantId: string,
  edit: RestaurantEditRequest,
): Promise<{ closed: boolean; restaurant: RestaurantCandidate }> {
  const response = await checkedFetch(`/v1/restaurants/${encodeURIComponent(restaurantId)}/edit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(edit),
  });
  forgetCachedRestaurants();
  const saved = (await response.json()) as { closed: boolean; restaurant: unknown };
  return { closed: saved.closed, restaurant: restaurantCandidateSchema.parse(saved.restaurant) };
}

/** Puts (liked) or takes away a heart on a dish of one of the user's visits. */
export async function setDishHeartApi(
  userId: string,
  visitId: string,
  dish: string,
  liked: boolean,
  token: string,
): Promise<"ok" | "liked_elsewhere" | "error"> {
  try {
    await checkedFetch(
      `/v1/users/${encodeURIComponent(userId)}/visits/${encodeURIComponent(visitId)}/dishes/${encodeURIComponent(dish)}/heart`,
      { method: liked ? "PUT" : "DELETE", headers: { Authorization: `Bearer ${token}` } },
    );
    return "ok";
  } catch (error) {
    if ((error as { code?: string }).code === "DISH_LIKED_ELSEWHERE") return "liked_elsewhere";
    return "error";
  }
}

/** The hearts of this user, as { visitId, dish } pairs. */
export async function fetchUserDishHearts(userId: string, token: string): Promise<Array<{ visitId: string; dish: string }>> {
  try {
    const response = await checkedFetch(`/v1/users/${encodeURIComponent(userId)}/dish-hearts`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await response.json()) as { hearts?: Array<{ visitId: string; dish: string }> };
    return Array.isArray(json.hearts) ? json.hearts : [];
  } catch {
    return [];
  }
}

/** Hearts per dish of a restaurant, without who put them. */
export async function fetchRestaurantDishHearts(restaurantId: string): Promise<Record<string, number>> {
  try {
    const response = await checkedFetch(`/v1/dish-hearts?restaurantId=${encodeURIComponent(restaurantId)}`);
    const json = (await response.json()) as { hearts?: Record<string, number> };
    return json.hearts ?? {};
  } catch {
    return {};
  }
}
