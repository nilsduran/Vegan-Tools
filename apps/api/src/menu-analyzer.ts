/**
 * @file menu-analyzer.ts
 * @description Gemini multimodal AI analyzer for restaurant menus (PDFs, images, and text).
 * Extracts dish titles, descriptions, and prices, and performs ethical vegan status classification
 * (`vegan`, `vegetarian`, `non-vegan`, `uncertain`) with reasoning and modification advice.
 */

import { randomUUID } from "node:crypto";
import { GoogleGenAI, MediaResolution, Type } from "@google/genai";
import {
  informativeMenuReason,
  menuDisplayText,
  menuDraftSchema,
  NOT_A_MENU_ERROR,
  visibleMenuDescription,
  type DietVerdict,
  type MenuItemModification,
  type MenuDraft,
  type MenuSection,
} from "@vegan-tools/domain";
import { dishKey } from "./community-edits.js";
import { generateWithFallback } from "./gemini.js";
import { MENU_MODELS, MENU_REVIEW_MODELS } from "./gemini-models.js";
import { wholeDishes } from "./partial-menu.js";
import { mayHaveMarks, reviewInBatches, verifyVeganDishes, type DishReview, type DishToReview, type MenuMarks } from "./menu-verification.js";

interface Upload {
  filename: string;
  mimetype: string;
  buffer: Buffer;
}

export interface MenuAnalysisOptions {
  highAccuracy?: boolean;
  includeDrinks?: boolean;
  isVegan?: boolean;
  isVegetarian?: boolean;
  restaurantName?: string;
  /**
   * Gets the dishes read so far, each time there are more, and all of them when the second
   * review starts. No dish is called vegan here before that review (`checking`).
   */
  onProgress?: (progress: { stage: "reading" | "checking"; sections: MenuSection[] }) => void;
}

export interface MenuAnalyzer {
  analyze(
    menu: MenuDraft,
    uploads: Upload[],
    options?: MenuAnalysisOptions,
  ): Promise<MenuDraft>;
}

/** The route gives up after 180 s; a long menu takes 20 to 40 s to write. */
const READING_BUDGET_MS = 170_000;
/** How many times to ask for the dishes that are missing, while there are any. */
const MAX_MISSING_ROUNDS = 3;
/** With less time than this left, what has been read is given as it is. */
const MIN_ROUND_MS = 15_000;

export class GeminiMenuAnalyzer implements MenuAnalyzer {
  async analyze(
    menu: MenuDraft,
    uploads: Upload[],
    options?: MenuAnalysisOptions,
  ): Promise<MenuDraft> {
    if (!process.env.GEMINI_API_KEY) {
      return demoMenu(menu, uploads, options);
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const deadline = Date.now() + READING_BUDGET_MS;
    const drinksInstruction = options?.includeDrinks
      ? "Extract food items and drinks. For wines, beers and beverages, audit ingredients and clarifiers for animal derivatives (isinglass, gelatin, albumin, carmine E120, honey)."
      : "Extract every food item from these menu files. Ignore drinks to save tokens and focus strictly on dining.";

    const dietaryContextInstruction = options?.isVegan
      ? `\nCRITICAL CONTEXT - 100% VEGAN RESTAURANT:
This restaurant is a confirmed 100% VEGAN establishment. All dishes, cheeses, milks, meats, patties, sausages, bacons, mayos, pastries, and ingredients served here are strictly plant-based by default (for example: "burger", "formatge", "cheese", "mayo", "bacon", "croissant" are all 100% vegan plant-based versions made by the restaurant, even if not prefixed with "vegan" on every single line).
Therefore, classify all regular dishes as "vegan" (verdict: "vegan"). Never mark them as "unknown", "vegetarian", or "non_vegetarian".
Set the reason to "100% vegan establishment; plant-based ingredients." (and in Catalan: "Local 100% vegà; ingredients d'origen vegetal.").`
      : options?.isVegetarian
        ? `\nCRITICAL CONTEXT - 100% VEGETARIAN RESTAURANT:
This restaurant is a confirmed 100% VEGETARIAN establishment. No animal meat or slaughter products (gelatin, rennet) are served here.
Classify dishes without dairy or egg as "vegan", and dishes with dairy or egg as "vegetarian". Never classify dishes as "non_vegetarian".`
        : "";

    const parts = [
      ...uploads.map((upload) => ({
        inlineData: {
          mimeType: upload.mimetype,
          data: upload.buffer.toString("base64"),
        },
      })),
      {
        text: `First decide "isMenu": true when the files are the menu of one restaurant, bar, café, hotel or delivery store (its dishes or drinks, with or without prices), even with other page content around it. False for anything else: articles, encyclopedia or blog posts about food or menus, reviews, guides listing several restaurants, recipes, app or software pages. When "isMenu" is false, return no sections.
${drinksInstruction}${dietaryContextInstruction}
Translate display text to English while retaining each original dish name.
Also translate section names, dish names and dish descriptions to Catalan.
The "name" must be the full translated dish name as printed, including meaningful qualifiers such as "with pappa al pomodoro and arugula".
The "nameCa" must be the full Catalan dish name. If the original dish name is a proper noun or already customary in Catalan, keep it natural rather than over-translating it.
Put separately printed ingredients, flavours, preparation details and descriptive text in "description".
Translate descriptions fully into English; never leave description in the source language when the display name has been translated.
Translate descriptions fully into Catalan in "descriptionCa"; never leave descriptionCa in English or the source language.
If the only descriptive text repeats the dish title, use an empty description instead.
If the only descriptive text repeats the dish title, use an empty descriptionCa as well.
Keep "reason" only for a short explanation of the dietary verdict; do not move the menu description there.
The reason must name the ingredient or uncertainty that supports the verdict. For example, explain that ice cream normally contains dairy instead of writing only "Vegetarian dessert".
Never return a reason that merely repeats a verdict label such as "Vegan dish", "Vegetarian option" or "Non-vegetarian item".
Use an empty string for description or price only when that information is absent from the source.
Never guess that a dish is vegan. Use "unknown" whenever ingredients are incomplete.
When one menu line contains selectable variants with different dietary implications, split them into separate items. For example, separate dairy ice-cream flavours from lemon or mandarin sorbets; sorbet is only probably vegan or unknown unless its ingredients or vegan marking rule out milk, egg, honey and gelatin.
Allowed verdicts: vegan, probably_vegan, vegetarian, probably_vegetarian, non_vegetarian, unknown.
For dishes that are vegetarian, probably_vegetarian, or non_vegetarian: ONLY if the printed menu explicitly states that the dish can be adapted to vegan (for example: "opció vegana disponible", "vegan option available", "ask without cheese", "demanar sense formatge", "canvi de llet per civada o soja", "tofu option"), set "modifiableTo" to "vegan" and put the explicit printed instruction in "modificationNote" (in English) and "modificationNoteCa" (in Catalan).
NEVER guess or invent cooking modifications if the printed menu does not explicitly mention that the dish can be adapted or customized.
For PDFs, include the 1-based PDF page number where each dish appears as sourcePage.
For multiple uploaded images, use the 1-based image position as sourcePage.
Return JSON matching the supplied schema.${options?.highAccuracy ? "\nExtract with maximum thoroughness. Perform a meticulous, comprehensive scan of all columns, sections, footers, and small print." : ""}`,
      },
    ];

    // Changing these instructions or the answer's format to go faster needs a dish-by-dish
    // comparison: every shorter version tried lost dishes or called more of them vegan
    // (docs/decisions.md, 22 December 2026).
    const request = {
      contents: [{ parts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isMenu: { type: Type.BOOLEAN },
            restaurantName: { type: Type.STRING },
            originalLanguage: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  nameCa: { type: Type.STRING },
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        originalName: { type: Type.STRING },
                        name: { type: Type.STRING },
                        nameCa: { type: Type.STRING },
                        description: { type: Type.STRING },
                        descriptionCa: { type: Type.STRING },
                        price: { type: Type.STRING },
                        verdict: {
                          type: Type.STRING,
                          enum: ["vegan", "probably_vegan", "vegetarian", "probably_vegetarian", "non_vegetarian", "unknown"],
                        },
                        reason: { type: Type.STRING },
                        reasonCa: { type: Type.STRING },
                        modifiableTo: {
                          type: Type.STRING,
                          enum: ["vegan", "vegetarian"],
                        },
                        modificationNote: { type: Type.STRING },
                        modificationNoteCa: { type: Type.STRING },
                        sourcePage: { type: Type.INTEGER },
                      },
                      required: ["originalName", "name", "nameCa", "description", "descriptionCa", "price", "verdict", "reason", "reasonCa"],
                    },
                  },
                },
                required: ["name", "nameCa", "items"],
              },
            },
          },
          required: ["isMenu", "restaurantName", "originalLanguage", "sections"],
        },
      },
    };

    // The text of a website has no pages to point to.
    const hasPages = uploads.some((upload) => !upload.mimetype.startsWith("text/"));
    // A dish keeps its id from the first time it is shown until the menu is ready.
    const ids = new Map<string, string>();
    const idOf = (place: string) => {
      const id = ids.get(place) ?? randomUUID();
      ids.set(place, id);
      return id;
    };
    const read = (raw: Record<string, unknown>, round = 0) =>
      readSections(raw, { hasPages, idOf: (place) => idOf(`${round}:${place}`), options });

    const onProgress = options?.onProgress;
    const report = (stage: "reading" | "checking", sections: MenuSection[]) =>
      onProgress?.({ stage, sections: options?.isVegan ? sections : withoutUnreviewedVegan(sections) });
    let shown = 0;
    const onText = (text: string) => {
      const partial = wholeDishes(text);
      if (partial?.isMenu !== true) return;
      const sections = tidySections(read(partial).filter((section) => section.items.length > 0));
      const dishes = sections.reduce((total, section) => total + section.items.length, 0);
      // A second model that starts over does not take back what is already on screen.
      if (dishes <= shown) return;
      shown = dishes;
      report("reading", sections);
    };

    const response = await generateWithFallback(ai, request, {
      feature: "menu",
      models: MENU_MODELS,
      budgetMs: READING_BUDGET_MS,
      attemptTimeoutMs: 120_000,
      hedgeAfterMs: 45_000,
      tryNextOnAnyError: true,
      onText: onProgress && onText,
    });

    const parsed = parseAnswer(response.text);

    if (parsed.isMenu === false) throw new Error(NOT_A_MENU_ERROR);

    const analyzed = menuDraftSchema.parse({
      ...menu,
      ...parsed,
      status: "ready",
      sections: read(parsed),
    });
    // An empty menu is a failed reading, not a menu: it was saved and shown as ready.
    const sectionsWithDishes = analyzed.sections.filter((section) => section.items.length > 0);
    if (sectionsWithDishes.length === 0) throw new Error("No dishes could be read in this menu.");
    const result: MenuDraft = {
      ...analyzed,
      sections: tidySections(sectionsWithDishes),
    };
    report("checking", result.sections);
    // Second look at the dishes called vegan (menu-verification.ts): rules, then a
    // focused AI review. It can only lower a verdict.
    const files = parts.slice(0, uploads.length);
    const hasMarks = uploads.some((upload) => !upload.mimetype.startsWith("text/") || mayHaveMarks(upload.buffer.toString("utf8")));
    const verify = async (sections: MenuSection[]) =>
      (await verifyVeganDishes({ ...result, sections }, {
        isVegan: options?.isVegan,
        review: (dishes) => reviewInBatches(dishes, (batch) => reviewVeganDishes(ai, batch)),
        readMarks: hasMarks ? (dishes) => readDishMarks(ai, files, dishes) : undefined,
      })).sections;

    // Gemini sometimes stops halfway through a menu and says that it has finished. Meanwhile, it is
    // asked for the dishes that are not in the list, until there are none.
    const readMissing = async (known: MenuSection[], round: number): Promise<MenuSection[]> => {
      const remaining = deadline - Date.now();
      if (remaining < MIN_ROUND_MS) return [];
      const answer = await generateWithFallback(ai, {
        ...request,
        contents: [{ parts: [...parts, { text: missingDishesPrompt(known) }] }],
      }, {
        feature: "menu_missing",
        models: MENU_MODELS,
        budgetMs: remaining,
        attemptTimeoutMs: 90_000,
        hedgeAfterMs: 45_000,
        tryNextOnAnyError: true,
      });
      return tidySections(withoutKnownDishes(read(parseAnswer(answer.text), round), known));
    };

    const verifying = [verify(result.sections)];
    // It is waited for below: until then, a failure must not count as unhandled, which stops the server.
    verifying[0]!.catch(() => undefined);
    let known = result.sections;
    try {
      for (let round = 1; round <= MAX_MISSING_ROUNDS; round += 1) {
        const missing = await readMissing(known, round);
        if (missing.length === 0) break;
        known = joinSections(known, missing);
        report("checking", known);
        const more = verify(missing);
        more.catch(() => undefined);
        verifying.push(more);
      }
    } catch {
      // What was read is still good.
    }
    const [first, ...rest] = await Promise.all(verifying);
    return { ...result, sections: rest.reduce(joinSections, first!) };
  }
}

function parseAnswer(text: string | undefined): Record<string, unknown> {
  const cleanJson = (text ?? "{}").trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleanJson || "{}") as Record<string, unknown>;
  } catch {
    const match = cleanJson.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("Failed to parse menu analysis JSON from AI response.");
    return JSON.parse(match[0]) as Record<string, unknown>;
  }
}

function missingDishesPrompt(known: MenuSection[]): string {
  const dishes = known.map((section) => ({ section: section.name, dishes: section.items.map((item) => item.originalName) }));
  return `The files have already been read once, and that reading may have stopped before the end. These are the dishes it found (JSON): ${JSON.stringify(dishes)}
Go through the files again from the first page to the last, and return in "sections" ONLY the dishes that are printed there and are not in that list, following all the instructions above. Use the same section names for dishes that belong to a section of the list.
Do not return a dish of the list again, not even translated, reworded, or in another size. When nothing is missing, which is the usual case, return "sections" as an empty array.`;
}

/** The dishes that are new, once each. */
function withoutKnownDishes(sections: MenuSection[], known: MenuSection[]): MenuSection[] {
  const seen = new Set(known.flatMap((section) => section.items).map((item) => dishKey(item.originalName)));
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        const key = dishKey(item.originalName);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    }))
    .filter((section) => section.items.length > 0);
}

/** Dishes go to the section with their name, when there is one, and the other sections at the end. */
function joinSections(sections: MenuSection[], more: MenuSection[]): MenuSection[] {
  const joined = sections.map((section) => ({ ...section, items: [...section.items] }));
  for (const section of more) {
    const same = joined.find(({ name }) => dishKey(name) === dishKey(section.name));
    if (same) same.items.push(...section.items);
    else joined.push({ ...section, items: [...section.items] });
  }
  return joined;
}

/** The dishes of an answer, whole or half-written, with every field in order. */
function readSections(
  raw: Record<string, unknown>,
  context: { hasPages: boolean; idOf: (place: string) => string; options?: MenuAnalysisOptions },
): MenuSection[] {
  const { hasPages, idOf, options } = context;
  return ((raw.sections as Array<Record<string, unknown>>) ?? []).map((section, sectionIndex) => ({
    id: idOf(`${sectionIndex}`),
    name: typeof section.name === "string" && section.name.trim() ? section.name.trim() : "Menu",
    nameCa: typeof section.nameCa === "string" && section.nameCa.trim() ? section.nameCa.trim() : (typeof section.name === "string" ? section.name : "Carta"),
    items: ((section.items as Array<Record<string, unknown>>) ?? []).map((item, itemIndex) => {
      const rawVerdict = String(item.verdict ?? "").toLowerCase().trim();
      const verdict =
        rawVerdict === "vegan" ||
        rawVerdict === "probably_vegan" ||
        rawVerdict === "vegetarian" ||
        rawVerdict === "probably_vegetarian" ||
        rawVerdict === "non_vegetarian"
          ? rawVerdict
          : "unknown";

      const originalName = typeof item.originalName === "string" && item.originalName.trim()
        ? item.originalName.trim()
        : typeof item.name === "string" && item.name.trim()
          ? item.name.trim()
          : "Dish";
      const name = typeof item.name === "string" && item.name.trim()
        ? item.name.trim()
        : originalName;
      const nameCa = typeof item.nameCa === "string" && item.nameCa.trim()
        ? item.nameCa.trim()
        : name;
      const description = typeof item.description === "string" ? item.description.trim() : "";
      const descriptionCa = typeof item.descriptionCa === "string" ? item.descriptionCa.trim() : description;
      const price = typeof item.price === "string" ? item.price.trim() : "";
      const reason = typeof item.reason === "string" && item.reason.trim()
        ? item.reason.trim()
        : "Ingredients analyzed";
      const reasonCa = typeof item.reasonCa === "string" && item.reasonCa.trim()
        ? item.reasonCa.trim()
        : reason;

      const modifiableTo =
        item.modifiableTo === "vegan" || item.modifiableTo === "vegetarian"
          ? item.modifiableTo
          : undefined;
      const modificationNote =
        typeof item.modificationNote === "string" && item.modificationNote.trim()
          ? item.modificationNote.trim()
          : undefined;
      const modificationNoteCa =
        typeof item.modificationNoteCa === "string" && item.modificationNoteCa.trim()
          ? item.modificationNoteCa.trim()
          : undefined;
      const explicitMods: MenuItemModification[] =
        modifiableTo && modificationNote
          ? [{ target: modifiableTo, note: modificationNote, noteCa: modificationNoteCa }]
          : [];

      let finalVerdict: DietVerdict = verdict;
      let finalReason = reason;
      let finalReasonCa = reasonCa;

      if (options?.isVegan) {
        if (finalVerdict !== "non_vegetarian") {
          finalVerdict = "vegan";
          if (finalReason === "Ingredients analyzed" || !finalReason) {
            finalReason = "100% vegan establishment; plant-based ingredients.";
            finalReasonCa = "Local 100% vegà; ingredients d'origen vegetal.";
          }
        }
      } else if (options?.isVegetarian) {
        if (finalVerdict === "non_vegetarian") {
          finalVerdict = "vegetarian";
          finalReason = "100% vegetarian establishment; no meat or fish.";
          finalReasonCa = "Local 100% vegetarià; sense carn ni peix.";
        }
      }

      return {
        id: idOf(`${sectionIndex}.${itemIndex}`),
        originalName,
        name,
        nameCa,
        description,
        descriptionCa,
        price,
        verdict: finalVerdict,
        reason: finalReason,
        reasonCa: finalReasonCa,
        modifiableTo,
        modificationNote,
        modificationNoteCa,
        modifications: explicitMods,
        sourcePage: hasPages && Number.isInteger(item.sourcePage) && Number(item.sourcePage) > 0 ? Number(item.sourcePage) : undefined,
      };
    }),
  }));
}

function tidySections(sections: MenuSection[]): MenuSection[] {
  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) => {
      const displayText = menuDisplayText({
        ...item,
        description: visibleMenuDescription(item),
      });
      return {
        ...item,
        name: displayText.name,
        description: displayText.description,
        descriptionCa: visibleMenuDescription({
          ...item,
          name: item.nameCa?.trim() || item.name,
          description: item.descriptionCa ?? "",
        }),
        reason: informativeMenuReason(item),
        reasonCa: item.reasonCa?.trim() || undefined,
      };
    }),
  }));
}

/** Hides the verdict of the dishes that the second review can still take out of the vegan group. */
function withoutUnreviewedVegan(sections: MenuSection[]): MenuSection[] {
  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.verdict === "vegan" || item.verdict === "probably_vegan"
        ? { ...item, verdict: "unknown" as const, reason: "", reasonCa: undefined, checking: true }
        : item),
  }));
}

export function isPracticalAdaptation(
  note: string,
  dishName: string,
  dishDescription = "",
  target?: "vegan" | "vegetarian",
) {
  const normalized = note.trim().toLowerCase();
  if (!normalized) return false;
  if (/(?:plant[- ]based|vegan)\s+(?:bolognese|meat|chicken|fish|cheese|cream|mayonnaise|mayo|pesto|sauce|protein)|tofu|tempeh|seitan|meat substitute|mock meat|alternative protein/i
    .test(normalized)) return false;

  const normalizedName = dishName.toLowerCase();
  const removed = normalized.match(
    /\b(?:without|omit(?:ting)?)\s+(?:the\s+)?(.+?)(?:[.;]|$)/i,
  )?.[1];
  if (!removed) return true;
  const removedIngredients = removed
    .replace(/\b(?:being|included|added)\b/g, "")
    .split(/\s*,\s*|\s+(?:and|or)\s+/)
    .map((ingredient) => ingredient.replace(/^(?:the|any)\s+/, "").trim())
    .filter(Boolean);
  if (removedIngredients.length > 2) return false;

  const describedIngredients = dishDescription
    .replace(/[()[\]]/g, "")
    .split(/\s*,\s*|\s+(?:and|with)\s+/)
    .map((ingredient) => ingredient.trim())
    .filter((ingredient) => ingredient.length > 2);
  if (
    describedIngredients.length >= 3 &&
    removedIngredients.length >= Math.ceil(describedIngredients.length / 2)
  ) return false;

  const meaningfulRemovedWords = removedIngredients.join(" ")
    .split(/\s+/)
    .map((word) => word.replace(/[^a-zà-ÿ]/gi, ""))
    .filter((word) => word.length >= 4 && !["with", "from", "sauce"].includes(word));
  if (meaningfulRemovedWords.some((word) => normalizedName.includes(word))) {
    return false;
  }

  const integratedDish =
    /\b(?:croquettes?|fritters?|tartares?|bolognese|burgers?|meatballs?|lasagnas?|cannellonis?|ravioli|stuffed|farcit|croquetes?|tartars?|hamburguesas?|mandonguilles?|canelons?|omelettes?|tortillas?)\b/i
      .test(normalizedName);
  if (integratedDish) return false;
  if (/\bbravas?\b/i.test(normalizedName) && /\bsauce\b/i.test(removed)) return false;
  if (
    /\b(caprese|parmigiana|parmesana)\b/i.test(normalizedName) &&
    /\b(cheese|mozzarella|burrata|parmesan|egg)\b/i.test(removed)
  ) return false;
  if (
    /\b(provolone|mozzarella|burrata|halloumi|camembert|brie|cheddar|parmesan|parmesano|fondue|raclette|cheese board)\b/i
      .test(normalizedName) &&
    /\b(cheese|provolone|mozzarella|burrata|halloumi|camembert|brie|cheddar|parmesan|dairy)\b/i
      .test(removed)
  ) return false;
  if (
    target === "vegan" &&
    /\b(coulant|lava cake|brownie|cheesecake|tiramisu|flan|custard|crepes?|waffles?)\b/i
      .test(normalizedName)
  ) return false;
  return true;
}

function demoMenu(
  menu: MenuDraft,
  uploads: Upload[],
  options?: { isVegan?: boolean; isVegetarian?: boolean },
): MenuDraft {
  const isVegan = options?.isVegan;
  const isVegetarian = options?.isVegetarian;
  return {
    ...menu,
    status: "ready",
    restaurantName: uploads[0]?.filename.replace(/\.[^.]+$/, "") ?? "Sample restaurant",
    originalLanguage: "unknown",
    sections: [
      {
        id: randomUUID(),
        name: isVegan ? "Plats 100% vegans" : "Review required",
        nameCa: isVegan ? "Plats 100% vegans" : "Revisió necessària",
        items: [
          {
            id: randomUUID(),
            originalName: isVegan ? "Plat vegà de la casa" : "Example dish",
            name: isVegan ? "Plat vegà de la casa" : "Example dish",
            nameCa: isVegan ? "Plat vegà de la casa" : "Plat d'exemple",
            description: isVegan
              ? "Elaborat exclusivament amb ingredients d'origen vegetal."
              : "Gemini is not configured. Replace this sample with the dishes visible in the uploaded menu.",
            price: "",
            verdict: isVegan ? "vegan" : isVegetarian ? "vegetarian" : "unknown",
            reason: isVegan
              ? "100% vegan establishment; plant-based ingredients."
              : isVegetarian
                ? "100% vegetarian establishment."
                : "No automated analysis was run.",
            reasonCa: isVegan
              ? "Local 100% vegà; ingredients d'origen vegetal."
              : isVegetarian
                ? "Local 100% vegetarià."
                : "No s'ha executat anàlisi automàtica.",
            modifications: [],
            sourcePage: 1,
          },
        ],
      },
    ],
  };
}

/**
 * What the menu prints next to the dishes called vegan. It is a question of its own because the
 * reading, which has everything else to do, overlooks the icons (a real menu had milk on 7 "vegan" dishes).
 */
async function readDishMarks(ai: GoogleGenAI, files: object[], dishes: DishToReview[]): Promise<MenuMarks> {
  const prompt = `These files are a restaurant menu. Many menus print small marks next to each dish: allergen icons (often coloured circles with a drawing), numbers or letters that a legend explains, or letters such as V, VG, VE, VEG.
First, in "legend", say in one or two sentences which marks this menu uses and what each one means. Use the printed legend. Without a legend, work out each icon from its drawing and from the dishes that have it: the one next to cheese, yoghurt and butter dishes is milk. When there are two different marks for vegetarian and vegan, the usual meaning is V = vegetarian and VG or VE = vegan, unless the legend says otherwise.
"tellsVeganFromVegetarian": true only when the menu has one mark for vegan dishes and a different one for vegetarian dishes.
Then, for each dish of the list below, find it in the files and return its "id"; in "printed", every icon or letter that you see on its line, between its name and its price, from left to right (for example "orange circle with wheat, purple circle with bottle"), or "none"; and in "marks" which of these are printed next to that very dish: milk, egg, fish, crustaceans, molluscs, vegetarian, vegan. Look closely at its own line: do not take the marks of the dish above or below. Report only marks that are printed, never ingredients that you suppose. Leave out other marks (gluten, nuts, soy, sesame, spicy). A dish without any of them has an empty list.
Dishes (JSON): ${JSON.stringify(dishes)}`;
  const response = await generateWithFallback(ai, {
    contents: [{ parts: [...files, { text: prompt }] }],
    config: {
      responseMimeType: "application/json",
      temperature: 0,
      // At the usual resolution the icons of some dishes are not seen, even when asked for.
      mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          legend: { type: Type.STRING },
          tellsVeganFromVegetarian: { type: Type.BOOLEAN },
          dishes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                printed: { type: Type.STRING },
                marks: { type: Type.ARRAY, items: { type: Type.STRING, enum: ["milk", "egg", "fish", "crustaceans", "molluscs", "vegetarian", "vegan"] } },
              },
              required: ["id", "printed", "marks"],
              propertyOrdering: ["id", "printed", "marks"],
            },
          },
        },
        required: ["legend", "tellsVeganFromVegetarian", "dishes"],
        propertyOrdering: ["legend", "tellsVeganFromVegetarian", "dishes"],
      },
    },
  }, {
    feature: "menu_marks",
    models: MENU_MODELS,
    budgetMs: 45_000,
    attemptTimeoutMs: 30_000,
    hedgeAfterMs: 15_000,
    tryNextOnAnyError: true,
  });
  const parsed = JSON.parse(response.text ?? "{}") as Partial<MenuMarks>;
  return {
    tellsVeganFromVegetarian: parsed.tellsVeganFromVegetarian === true,
    dishes: Array.isArray(parsed.dishes) ? parsed.dishes.filter((dish) => Array.isArray(dish?.marks)) : [],
  };
}

/** AI review of only the dishes called vegan: hidden animal ingredients typical of each dish. */
async function reviewVeganDishes(ai: GoogleGenAI, dishes: DishToReview[]): Promise<DishReview[]> {
  const prompt = `You double-check restaurant dishes that were classified as vegan, for ethical vegans.
For each dish, judge whether it is likely to contain an animal-derived ingredient that its name or description does not state but that this kind of dish commonly contains in restaurants (for example meat or fish stock in rice, soups and risotto; butter or lard in pastry, bread or sauces; egg in fresh pasta, batter or mayonnaise; cheese in pesto; honey in dressings; fish sauce or shrimp paste in South-East Asian dishes; anchovies in Caesar dressing; gelatine in desserts).
risk: "none" when nothing typical is a concern, "possible" when some restaurants make it with an animal ingredient, "likely" when most do.
kind: "slaughter" for meat, fish, seafood, stock, lard or gelatine; "secretion" for dairy, egg or honey.
reason: one short English sentence telling what to ask the staff; reasonCa: the same in Catalan.
Do not flag ingredients that are clearly plant-based (soy milk, vegan cheese, olive oil).
Dishes (JSON): ${JSON.stringify(dishes)}`;
  const response = await generateWithFallback(ai, {
    contents: [prompt],
    config: {
      responseMimeType: "application/json",
      temperature: 0,
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            risk: { type: Type.STRING, enum: ["none", "possible", "likely"] },
            ingredient: { type: Type.STRING },
            kind: { type: Type.STRING, enum: ["slaughter", "secretion"] },
            reason: { type: Type.STRING },
            reasonCa: { type: Type.STRING },
          },
          required: ["id", "risk"],
        },
      },
    },
  }, {
    feature: "menu_review",
    models: MENU_REVIEW_MODELS,
    budgetMs: 45_000,
    attemptTimeoutMs: 30_000,
    hedgeAfterMs: 15_000,
    tryNextOnAnyError: true,
  });
  const parsed = JSON.parse(response.text ?? "[]") as DishReview[];
  return Array.isArray(parsed) ? parsed : [];
}
