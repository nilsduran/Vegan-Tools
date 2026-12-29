/**
 * @file gemini-models.ts
 * @description Which Gemini models the app uses, in order. The only place to change them:
 * a model set in an environment variable outlived its retirement without anyone noticing.
 *
 * Compared on 22 December 2026 (docs/decisions.md). Before changing one, run
 * `npm run eval:models -- <model>`, and add its price to gemini-budget.ts.
 */

/** Cheapest one, with the same verdicts. Google may retire it from 7 May 2027; the next one then takes over. */
const CHEAPEST = "gemini-3.1-flash-lite";
/** Its successor, with prices about 20 % (input) and 65 % (output) higher. */
const SUCCESSOR = "gemini-3.5-flash-lite";
/** Several times the price: only when both of the others fail, and only for short answers. */
const LAST_RESORT = "gemini-3.6-flash";

/** Photos, labels and links. */
export const SCAN_MODELS = [CHEAPEST, SUCCESSOR, LAST_RESORT];
/**
 * Menus start with the successor: the cheapest often stops halfway without saying so (the same
 * web menu gave 27, 15 and 7 dishes). The last resort is left out: one long menu could spend a day's budget.
 */
export const MENU_MODELS = [SUCCESSOR, CHEAPEST];
/**
 * Menus read in steps (step-menu-analyzer.ts). Through OpenRouter, DeepSeek copies and GPT-6 Luna
 * translates; Gemini copies the PDFs and what DeepSeek cannot; Decision 2 judges every dish. Compared on
 * 28 and 29 December 2026 with other readers and 13 judges (docs/decisions.md).
 */
export const MENU_COPY_MODEL = "deepseek/deepseek-v4.1-flash-1214";
export const MENU_COPY_RESERVE_MODELS = [CHEAPEST, SUCCESSOR];
export const MENU_JUDGE_MODEL = "gemini-decision-2";
export const MENU_TRANSLATE_MODEL = "openai/gpt-6-luna";
/** Second look at the dishes called vegan: short, and the cheapest missed none. */
export const MENU_REVIEW_MODELS = [CHEAPEST, SUCCESSOR];
/**
 * A restaurant's website, with Google Search. Both find the same ones; the successor makes less than
 * half the searches and takes less than half the time (50 places, 28 December 2026).
 */
export const WEBSITE_MODELS = [SUCCESSOR, CHEAPEST];
/** Google Search for products and brands, and tidying up comments. */
export const SEARCH_MODELS = [CHEAPEST, SUCCESSOR];
export const TEXT_MODELS = [CHEAPEST, SUCCESSOR];
