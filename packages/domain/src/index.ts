/**
 * @file index.ts
 * @description Public entry point for `@vegan-tools/domain`.
 * Re-exports domain schemas, GTIN validation, ingredient dictionary, classification engine,
 * recipe veganizer, menu utilities, and curated restaurant collections.
 */

export * from "./schemas.js";
export * from "./gtin.js";
export * from "./product-correction.js";
export * from "./ingredient-dictionary.js";
export * from "./classifier.js";
export { scanAnimalTerms } from "./animal-lexicon.js";
export * from "./label-reading.js";
export * from "./recipe.js";
export * from "./menu.js";
export * from "./featured-restaurants.js";
export * from "./address.js";
export * from "./opening-hours.js";
export * from "./cookbook.js";
export * from "./user.js";
export * from "./curated-menus.js";
export * from "./closed-venues.js";
export * from "./external-ratings.js";
export * from "./scanned-code.js";
export * from "./restaurant-diet.js";
