/**
 * @file gemini-models.ts
 * @description Which Gemini models the app uses, in order. The only place to change them:
 * a model set in an environment variable outlived its retirement without anyone noticing.
 *
 * Compared on 22 December 2026 (docs/decisions.md). Before changing one, run
 * `npm run eval:models -- <model>`, and add its price to gemini-budget.ts.
 */

/** Cheapest one that got the same answers. Google may retire it from 7 May 2027; the next one then takes over. */
const CHEAPEST = "gemini-3.1-flash-lite";
/** Its successor, with prices about 20 % (input) and 65 % (output) higher. */
const SUCCESSOR = "gemini-3.5-flash-lite";
/** Several times the price: only when both of the others fail, and only for short answers. */
const LAST_RESORT = "gemini-3.6-flash";

/** Photos, labels and links. */
export const SCAN_MODELS = [CHEAPEST, SUCCESSOR, LAST_RESORT];
/** Menus are long: one read with the last resort could spend a whole day's budget. */
export const MENU_MODELS = [CHEAPEST, SUCCESSOR];
/** Reading a menu again starts with the other model: the first would repeat its mistakes. */
export const MENU_REREAD_MODELS = [SUCCESSOR, CHEAPEST];
/** Google Search (websites, products, brands) and tidying up comments. */
export const SEARCH_MODELS = [CHEAPEST, SUCCESSOR];
export const TEXT_MODELS = [CHEAPEST, SUCCESSOR];
