/**
 * @file schemas.ts
 * @description Core Zod schemas and TypeScript domain contracts for Vegan Tools.
 * Defines models for product classification, ingredients, restaurant metadata,
 * discovered menus, dishes, and community reviews.
 */

import { z } from "zod";

export const dietVerdictSchema = z.preprocess(
  (value) => value === "not_vegetarian" ? "non_vegetarian" : value,
  z.enum([
    "vegan",
    "probably_vegan",
    "vegetarian",
    "probably_vegetarian",
    "non_vegetarian",
    "unknown",
  ]),
);
export type DietVerdict = z.infer<typeof dietVerdictSchema>;

export const ingredientStatusSchema = z.enum([
  "vegan",
  "vegetarian",
  "non_vegetarian",
  "ambiguous",
]);
export type IngredientStatus = z.infer<typeof ingredientStatusSchema>;

export const ingredientFindingSchema = z.object({
  id: z.string(),
  name: z.string(),
  matchedAlias: z.string(),
  status: ingredientStatusSchema,
  reason: z.string(),
  eNumber: z.string().optional(),
  substitutions: z.array(z.string()).default([]),
});
export type IngredientFinding = z.infer<typeof ingredientFindingSchema>;

export const assuranceSchema = z.enum([
  "certified",
  "manufacturer",
  "label_based",
  "external",
  "unverified",
]);
export type Assurance = z.infer<typeof assuranceSchema>;

export const evidenceSchema = z.object({
  id: z.string(),
  sourceType: z.enum([
    "certification",
    "manufacturer",
    "package_label",
    "open_food_facts",
    "open_beauty_facts",
    "automated_extraction",
  ]),
  sourceName: z.string(),
  sourceUrl: z.string().url().optional(),
  capturedAt: z.string(),
  market: z.string().default("ES"),
  license: z.string().optional(),
  reviewerId: z.string().optional(),
  ingredientsText: z.string().optional(),
  traces: z.array(z.string()).default([]),
});
export type Evidence = z.infer<typeof evidenceSchema>;

/** What a person says that a scanned product is. */
export const productCorrectionSchema = z.object({
  verdict: dietVerdictSchema,
  reason: z.string(),
  reasonCa: z.string().optional(),
  correctedAt: z.string(),
});
export type ProductCorrection = z.infer<typeof productCorrectionSchema>;

export const productResultSchema = z.object({
  gtin: z.string(),
  productName: z.string().optional(),
  brand: z.string().optional(),
  imageUrl: z.string().url().optional(),
  ingredientsImageUrl: z.string().url().optional(),
  verdict: dietVerdictSchema,
  assurance: assuranceSchema,
  definitive: z.boolean(),
  reason: z.string(),
  /** Only when the AI or a person wrote the reason: the web translates ours. */
  reasonCa: z.string().optional(),
  matchedIngredients: z.array(z.string()).default([]),
  findings: z.array(ingredientFindingSchema).default([]),
  classifierVersion: z.string().default("legacy"),
  traces: z.array(z.string()).default([]),
  verifiedAt: z.string().optional(),
  revision: z.number().int().positive().default(1),
  evidence: z.array(evidenceSchema).default([]),
  /** Which database identified the product: food, cosmetics, or anything else. */
  category: z.enum(["food", "beauty", "other"]).optional(),
  isBeautyProduct: z.boolean().optional(),
  crueltyFree: z.boolean().optional(),
  crueltyFreeCertifications: z.array(z.string()).optional(),
  labels: z.array(z.string()).optional(),
  /** Set when a person has corrected the verdict (`correctProduct`). */
  correction: productCorrectionSchema.optional(),
});
export type ProductResult = z.infer<typeof productResultSchema>;

export const productCorrectionRequestSchema = z.object({
  verdict: dietVerdictSchema,
  rawNote: z.string().max(1_000).default(""),
});
export type ProductCorrectionRequest = z.infer<typeof productCorrectionRequestSchema>;

/** What a photo or a scanned link shows, for the universal scanner. */
export const scanSubjectSchema = z.enum([
  "ingredient_label",
  "food",
  "cosmetic",
  "clothing",
  "activity",
  "place",
  "menu",
  "other",
]);
export type ScanSubject = z.infer<typeof scanSubjectSchema>;

export const scanSourceSchema = z.object({
  title: z.string().optional(),
  url: z.string().url(),
});
export type ScanSource = z.infer<typeof scanSourceSchema>;

/** What the AI understood of an ingredient list it read from a photo. The words are as written on the label. */
export const labelReadingSchema = z.object({
  /** The list as it was read: the reading says nothing about words added later. */
  text: z.string(),
  /** From a killed animal: meat, fish, gelatine, carmine... */
  slaughter: z.array(z.string()),
  /** Dairy, eggs, honey, beeswax... */
  secretion: z.array(z.string()),
  /** Of animal or plant origin, and the label does not say which. */
  unsure: z.array(z.string()),
  /** Not understood well enough to say. */
  unknown: z.array(z.string()),
});
export type LabelReading = z.infer<typeof labelReadingSchema>;

export const universalScanResultSchema = z.object({
  subject: scanSubjectSchema,
  title: z.string(),
  brand: z.string().optional(),
  verdict: dietVerdictSchema,
  reason: z.string(),
  concerns: z.array(z.string()).default([]),
  alternatives: z.array(z.string()).default([]),
  ingredientsText: z.string().optional(),
  findings: z.array(ingredientFindingSchema).default([]),
  traces: z.array(z.string()).default([]),
  labelReading: labelReadingSchema.optional(),
  /** label_based when the verdict comes from the ingredients on a label; unverified for AI identification. */
  assurance: assuranceSchema,
  gtin: z.string().optional(),
  menuUrl: z.string().url().optional(),
  sources: z.array(scanSourceSchema).default([]),
});
export type UniversalScanResult = z.infer<typeof universalScanResultSchema>;

export const brandEthicsSchema = z.object({
  brand: z.string(),
  status: z.enum(["cruelty_free", "tests_on_animals", "unknown"]),
  summary: z.string(),
  sources: z.array(scanSourceSchema).default([]),
  checkedAt: z.string(),
});
export type BrandEthics = z.infer<typeof brandEthicsSchema>;

/**
 * Precautionary cap for automatic identification (photos, web pages, product names):
 * it can suggest "probably vegan" but never a definitive vegan or vegetarian verdict.
 * A false "not vegan" is the safe error; a false "vegan" is not.
 */
export function capAutomatedVerdict(verdict: DietVerdict): DietVerdict {
  if (verdict === "vegan") return "probably_vegan";
  if (verdict === "vegetarian") return "probably_vegetarian";
  return verdict;
}

export const ingredientAnalysisSchema = z.object({
  verdict: dietVerdictSchema,
  assurance: assuranceSchema,
  definitive: z.boolean(),
  reason: z.string(),
  matchedIngredients: z.array(z.string()).default([]),
  findings: z.array(ingredientFindingSchema).default([]),
  classifierVersion: z.string(),
  traces: z.array(z.string()).default([]),
});
export type IngredientAnalysis = z.infer<typeof ingredientAnalysisSchema>;

export const recipeSubstitutionSchema = z.object({
  ingredientId: z.string(),
  ingredient: z.string(),
  detectedText: z.string().optional(),
  originalAmount: z.string().optional(),
  selectedSuggestion: z.string(),
  reason: z.string(),
  guidance: z.string(),
  suggestions: z.array(z.string()).min(1),
});
export type RecipeSubstitution = z.infer<typeof recipeSubstitutionSchema>;

export const recipeAnalysisSchema = z.object({
  originalText: z.string(),
  veganizedText: z.string(),
  verdict: dietVerdictSchema,
  summary: z.string(),
  classifierVersion: z.string(),
  findings: z.array(ingredientFindingSchema),
  substitutions: z.array(recipeSubstitutionSchema),
});
export type RecipeAnalysis = z.infer<typeof recipeAnalysisSchema>;

export const menuItemModificationSchema = z.object({
  target: z.enum(["vegan", "vegetarian"]),
  note: z.string(),
  noteCa: z.string().optional(),
  /** A suggestion the menu does not state: the dish may be adaptable, ask at the restaurant. */
  suggested: z.boolean().optional(),
});
export type MenuItemModification = z.infer<typeof menuItemModificationSchema>;

export const menuItemSchema = z.object({
  id: z.string(),
  originalName: z.string(),
  name: z.string(),
  nameCa: z.string().optional(),
  description: z.string().default(""),
  descriptionCa: z.string().optional(),
  price: z.string().default(""),
  verdict: dietVerdictSchema,
  reason: z.string().default(""),
  reasonCa: z.string().optional(),
  modificationNote: z.string().optional(),
  modificationNoteCa: z.string().optional(),
  modifiableTo: z.enum(["vegan", "vegetarian"]).optional(),
  modifications: z.array(menuItemModificationSchema).default([]),
  sourcePage: z.number().int().positive().optional(),
  /** Maybe vegan, still waiting for the second review: its verdict is "unknown" until then. */
  checking: z.boolean().optional(),
});
export type MenuItem = z.infer<typeof menuItemSchema>;

export const menuSectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  nameCa: z.string().optional(),
  /** What the menu prints under the title, for all its dishes: "with chips", "ask for the vegan version". */
  note: z.string().optional(),
  noteCa: z.string().optional(),
  items: z.array(menuItemSchema),
});
export type MenuSection = z.infer<typeof menuSectionSchema>;

export const menuSourceFileSchema = z.object({
  name: z.string(),
  mimeType: z.string(),
  url: z.string(),
});
export type MenuSourceFile = z.infer<typeof menuSourceFileSchema>;

export const menuDraftSchema = z.object({
  id: z.string(),
  editToken: z.string(),
  status: z.enum(["processing", "ready", "failed", "published"]),
  /** Only while "processing": looking for the menu, reading its dishes, reviewing the vegan ones. */
  stage: z.enum(["finding", "reading", "checking"]).optional(),
  restaurantName: z.string().default(""),
  sourceLabel: z.string().default("Uploaded menu"),
  sourceUrl: z.string().url().optional(),
  sourceFiles: z.array(menuSourceFileSchema).default([]),
  sourceCapturedAt: z.string(),
  /** The last time the website was seen to still give the menu that was read. */
  sourceCheckedAt: z.string().optional(),
  /** Of the files that were read, to know whether the website still gives them when they are no longer kept. */
  sourceHash: z.string().optional(),
  service: z.string().optional(),
  validOn: z.string().optional(),
  originalLanguage: z.string().default("unknown"),
  sections: z.array(menuSectionSchema).default([]),
  communityNotes: z.string().optional(),
  communityNotesCa: z.string().optional(),
  error: z.string().optional(),
  /** Read for another place of the same brand. Set each time it is shown, never saved for everyone. */
  brandMenu: z.boolean().optional(),
  publicSlug: z.string().optional(),
  createdAt: z.string(),
  originalDeleteAt: z.string(),
});
export type MenuDraft = z.infer<typeof menuDraftSchema>;

export const menuPatchSchema = menuDraftSchema
  .pick({
    restaurantName: true,
    sourceLabel: true,
    sourceUrl: true,
    service: true,
    validOn: true,
    originalLanguage: true,
    sections: true,
    communityNotes: true,
    communityNotesCa: true,
  })
  .partial();
export type MenuPatch = z.infer<typeof menuPatchSchema>;

export const dishFeedbackRequestSchema = z.object({
  verdict: dietVerdictSchema,
  rawNote: z.string().max(1_000).default(""),
  targetModification: z.enum(["vegan", "vegetarian"]).optional(),
  /** Whose menu it is, to correct the one everyone sees. */
  restaurantId: z.string().max(300).optional(),
});
export type DishFeedbackRequest = z.infer<typeof dishFeedbackRequestSchema>;

/** That a dish is wrongly classified, from anyone: it is reviewed, and changes nothing by itself. */
export const dishReportRequestSchema = z.object({
  /** What the app was showing. */
  verdict: dietVerdictSchema,
  note: z.string().max(500).default(""),
  restaurantId: z.string().max(300).optional(),
});
export type DishReportRequest = z.infer<typeof dishReportRequestSchema>;

export const restaurantNotesRequestSchema = z.object({
  rawNotes: z.string().max(2_000).default(""),
});
export type RestaurantNotesRequest = z.infer<typeof restaurantNotesRequestSchema>;

/** One source's rating of a venue. */
export const externalRatingSourceSchema = z.object({
  source: z.string(),
  sourceName: z.string(),
  sourceUrl: z.string().url(),
  /** Set when the source's licence asks for a link to it (CC BY). */
  licenseUrl: z.string().url().optional(),
  /** Converted to 1–5 so it can be blended with our own reviews. */
  rating: z.number(),
  /** The average on the source's own scale. */
  rawAverage: z.number(),
  /** Missing when the source publishes a score but not how many reviews it comes from (Spinach Guide). */
  votes: z.number().optional(),
  capturedAt: z.string(),
});
export type ExternalRatingSource = z.infer<typeof externalRatingSourceSchema>;

/** Every source's rating of a venue, merged into one. */
export const externalRatingSchema = z.object({
  /** Weighted mean of the sources' ratings, 1–5. */
  rating: z.number(),
  /** How many own reviews it is worth when blending, at most EXTERNAL_RATING_PRIOR_WEIGHT. */
  weight: z.number(),
  /** Votes of the sources that publish them. */
  votes: z.number(),
  sources: z.array(externalRatingSourceSchema).min(1),
});
export type ExternalRating = z.infer<typeof externalRatingSchema>;

export const restaurantCandidateSchema = z.object({
  id: z.string(),
  name: z.string(),
  address: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  websiteUrl: z.string().url().optional(),
  mapUrl: z.string().url(),
  provider: z.enum(["openstreetmap", "geoapify", "foursquare", "overture", "curated", "custom"]).default("openstreetmap"),
  openingHours: z.string().optional(),
  cuisine: z.string().optional(),
  price: z.string().optional(),
  tags: z.array(z.string()).optional(),
  isVegan: z.boolean().optional(),
  isVegetarian: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isOpenNow: z.boolean().optional(),
  rating: z.number().optional(),
  externalRating: externalRatingSchema.optional(),
  imageUrl: z.string().url().optional(),
  placeType: z.enum(["restaurant", "city", "locality"]).default("restaurant").optional(),
});
export type RestaurantCandidate = z.infer<typeof restaurantCandidateSchema>;

/** A correction to a restaurant: only the fields that change. An empty website or hours removes them. */
export const restaurantEditRequestSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  address: z.string().trim().min(3).max(200).optional(),
  websiteUrl: z.union([z.literal(""), z.string().trim().max(500).url().startsWith("https://")]).optional(),
  openingHours: z.string().trim().max(300).optional(),
  isVegan: z.boolean().optional(),
  isVegetarian: z.boolean().optional(),
  permanentlyClosed: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
});
export type RestaurantEditRequest = z.infer<typeof restaurantEditRequestSchema>;

export const addRestaurantRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(3).max(200),
  websiteUrl: z.string().trim().max(500).optional(),
});
export type AddRestaurantRequest = z.infer<typeof addRestaurantRequestSchema>;

export const restaurantReviewSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  userId: z.string(),
  userName: z.string(),
  userAvatarUrl: z.string().url().optional(),
  leavesScore: z.number().min(0.5).max(5),
  comment: z.string().max(500).default(""),
  tags: z.array(z.string()).optional(),
  photos: z.array(z.string()).optional(),
  /** The dishes this reviewer liked at the place (issue 122). */
  likedDishes: z.array(z.string()).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RestaurantReview = z.infer<typeof restaurantReviewSchema>;

export const restaurantReviewStatsSchema = z.object({
  averageLeaves: z.number(),
  totalReviews: z.number().int().nonnegative(),
  distribution: z.object({
    1: z.number().int().nonnegative(),
    2: z.number().int().nonnegative(),
    3: z.number().int().nonnegative(),
    4: z.number().int().nonnegative(),
    5: z.number().int().nonnegative(),
  }),
});
export type RestaurantReviewStats = z.infer<typeof restaurantReviewStatsSchema>;

export const createReviewRequestSchema = z.object({
  leavesScore: z.number().min(0.5).max(5),
  comment: z.string().max(500).optional().default(""),
  tags: z.array(z.string().max(60)).max(12).optional(),
  // Shown to everyone as links and images: web addresses or inline images only.
  photos: z.array(z.string().regex(/^(?:https:\/\/|data:image\/)/)).max(6).optional(),
});
export type CreateReviewRequest = z.infer<typeof createReviewRequestSchema>;

export const restaurantVisitLogSchema = z.object({
  id: z.string(),
  userId: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  restaurantAddress: z.string().optional(),
  restaurantImage: z.string().optional(),
  cuisine: z.string().optional(),
  visitDate: z.string().optional(),
  rating: z.number().min(0.5).max(5),
  notes: z.string().optional().default(""),
  dishesTried: z.array(z.string()).default([]),
  tags: z.array(z.string()).optional(),
  photos: z.array(z.string()).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RestaurantVisitLog = z.infer<typeof restaurantVisitLogSchema>;

export const saveVisitLogInputSchema = z.object({
  id: z.string().optional(),
  userId: z.string().optional(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  restaurantAddress: z.string().optional(),
  restaurantImage: z.string().optional(),
  cuisine: z.string().optional(),
  visitDate: z.string().optional(),
  rating: z.number().min(0.5).max(5),
  notes: z.string().optional().default(""),
  dishesTried: z.array(z.string()).default([]),
  tags: z.array(z.string()).optional(),
  photos: z.array(z.string()).optional(),
});
export type SaveVisitLogInput = z.infer<typeof saveVisitLogInputSchema>;


