/**
 * @file step-menu-analyzer.ts
 * @description Reads a menu in three steps, each with the cheapest model that does it well: one copies
 * the dishes, another judges them looking at the original, and another translates them. It costs about
 * a tenth of asking one model for everything, and calls fewer dishes vegan by mistake (docs/decisions.md).
 *
 * Without OPENROUTER_API_KEY, or when a step fails, the menu is read as before (GeminiMenuAnalyzer).
 */

import { randomUUID } from "node:crypto";
import { menuDraftSchema, NOT_A_MENU_ERROR, type DietVerdict, type MenuDraft, type MenuItem, type MenuSection } from "@vegan-tools/domain";
import { dishKey } from "./community-edits.js";
import { DailyLimitError } from "./gemini-budget.js";
import { canSuggest, GeminiMenuAnalyzer, isPracticalAdaptation, tidySections, type MenuAnalysisOptions, type MenuAnalyzer, type Upload } from "./menu-analyzer.js";
import { copyMenu, type CopiedDish, type MenuCopy } from "./menu-copy.js";
import { judgeDishes, type Judgement } from "./menu-judge.js";
import { translateDishes, type Translation } from "./menu-translate.js";
import { applyDishRules, doubtUnconfirmedDishes, saysVegan } from "./menu-verification.js";
import { veganMarksInPdf } from "./pdf-marks.js";
import { withoutRepeatedPages } from "./pdf-pages.js";

/** The route gives up after 180 s. */
const TOTAL_BUDGET_MS = 170_000;

/** menu-verification.ts recognises "marked" as the menu's own word. */
const REASONS: Record<DietVerdict | "marked" | "unmarked" | "animalAllergen", { reason: string; reasonCa: string }> = {
  marked: { reason: "Marked as vegan on the menu.", reasonCa: "La carta l'indica com a vegà." },
  unmarked: { reason: "The menu marks its vegan dishes, and this one does not have the mark: ask the staff.", reasonCa: "La carta marca els plats vegans i aquest no porta la marca: pregunta-ho al personal." },
  animalAllergen: { reason: "The menu marks it with milk, egg, fish or shellfish: ask the staff.", reasonCa: "La carta hi marca llet, ou, peix o marisc: pregunta-ho al personal." },
  vegan: { reason: "Nothing of animal origin in what the menu lists.", reasonCa: "Res d'origen animal en el que diu la carta." },
  probably_vegan: { reason: "Normally has nothing of animal origin, but the menu does not confirm it: ask the staff.", reasonCa: "Normalment no porta res d'origen animal, però la carta no ho confirma: pregunta-ho al personal." },
  vegetarian: { reason: "It has, or normally has, dairy, egg or honey.", reasonCa: "Porta, o sol portar, làctics, ou o mel." },
  probably_vegetarian: { reason: "It may have dairy, egg or honey: ask the staff.", reasonCa: "Pot portar làctics, ou o mel: pregunta-ho al personal." },
  non_vegetarian: { reason: "It has, or normally has, meat, fish or their stock.", reasonCa: "Porta, o sol portar, carn, peix o el seu brou." },
  unknown: { reason: "The menu does not say what it is made of: ask the staff.", reasonCa: "La carta no diu de què està fet: pregunta-ho al personal." },
};
const VEGAN_PLACE = { reason: "100% vegan establishment; plant-based ingredients.", reasonCa: "Local 100% vegà; ingredients d'origen vegetal." };
const VEGETARIAN_PLACE = { reason: "100% vegetarian establishment; no meat or fish.", reasonCa: "Local 100% vegetarià; sense carn ni peix." };

interface ReadDish extends CopiedDish {
  id: string;
  /** Which file it is in. */
  file: number;
}

export class StepMenuAnalyzer implements MenuAnalyzer {
  constructor(
    private readonly before: MenuAnalyzer = new GeminiMenuAnalyzer(),
    private readonly steps = { copy: copyMenu, judge: judgeDishes, translate: translateDishes },
  ) {}

  async analyze(menu: MenuDraft, originals: Upload[], options: MenuAnalysisOptions = {}): Promise<MenuDraft> {
    if (!process.env.OPENROUTER_API_KEY || !process.env.GEMINI_API_KEY || options.includeDrinks) {
      return this.before.analyze(menu, originals, options);
    }
    const deadline = Date.now() + TOTAL_BUDGET_MS;
    const smaller = await Promise.all(originals.map(({ mimetype, buffer }) =>
      mimetype === "application/pdf" ? withoutRepeatedPages(buffer) : undefined));
    const uploads = originals.map((upload, file) => ({ ...upload, buffer: smaller[file]?.buffer ?? upload.buffer }));
    // With several files, the page of a dish is the position of its file.
    const pages = originals.length === 1 ? smaller[0]?.pages : undefined;
    const read = await this.readOrAsBefore(menu, uploads, options, deadline);
    return pages ? withOriginalPages(read, pages) : read;
  }

  private async readOrAsBefore(menu: MenuDraft, uploads: Upload[], options: MenuAnalysisOptions, deadline: number): Promise<MenuDraft> {
    try {
      return await this.read(menu, uploads, options);
    } catch (error) {
      if (error instanceof DailyLimitError || (error instanceof Error && error.message === NOT_A_MENU_ERROR)) throw error;
      console.warn("The menu could not be read in steps; reading it as before.", error instanceof Error ? error.message : error);
      return this.before.analyze(menu, uploads, { ...options, budgetMs: deadline - Date.now() });
    }
  }

  private async read(menu: MenuDraft, uploads: Upload[], options: MenuAnalysisOptions): Promise<MenuDraft> {
    // A dish keeps its id from the first time it is shown.
    const ids = new Map<string, string>();
    const idOf = (place: string) => {
      const id = ids.get(place) ?? randomUUID();
      ids.set(place, id);
      return id;
    };
    const soFar: CopiedDish[][] = uploads.map(() => []);
    const dishesRead = () => withoutRepeated(soFar.flatMap((dishes, file) =>
      dishes.map((dish, index) => ({ ...dish, file, id: idOf(`${file}.${index}`) }))));
    const show = (stage: "reading" | "checking", dishes: ReadDish[]) =>
      options.onProgress?.({ stage, sections: sectionsOf(dishes, uploads, idOf, (dish) => asPrinted(dish)) });

    let shown = 0;
    const copies = await Promise.all(uploads.map((upload, file) =>
      this.steps.copy(upload, options.onProgress && ((dishes) => {
        if (dishes.length <= soFar[file]!.length) return;
        soFar[file] = dishes;
        const all = dishesRead();
        if (all.length > shown) show("reading", all);
        shown = Math.max(shown, all.length);
      }))));
    copies.forEach((copy, file) => { soFar[file] = copy.isMenu ? copy.dishes : []; });
    if (copies.every((copy) => !copy.isMenu)) throw new Error(NOT_A_MENU_ERROR);
    const dishes = dishesRead();
    if (dishes.length === 0) throw new Error("No dishes could be read in this menu.");
    show("checking", dishes);

    const sectionNames = [...new Set(dishes.map((dish) => dish.section).filter(Boolean))];
    const [judgements, translations] = await Promise.all([
      this.judge(uploads, copies, dishes, options),
      this.steps.translate([...sectionNames.map((name) => ({ name, text: "" })), ...dishes]),
    ]);
    const sectionTranslations = new Map(sectionNames.map((name, index) => [name, translations[index]!]));
    const byDish = new Map(dishes.map((dish, index) => [dish.id, {
      judgement: judgements.get(dish.id),
      translation: translations[sectionNames.length + index]!,
    }]));

    const sections = sectionsOf(dishes, uploads, idOf, (dish) => {
      const { judgement, translation } = byDish.get(dish.id)!;
      return finished(dish, judgement, translation, options);
    }, sectionTranslations);
    const read = menuDraftSchema.parse({
      ...menu,
      status: "ready",
      restaurantName: copies.find((copy) => copy.restaurantName)?.restaurantName ?? menu.restaurantName,
      sections: tidySections(sections),
    });
    if (options.isVegan) return read;
    // In a text there are no icons to mistake.
    const isText = new Set(dishes.filter(({ file }) => uploads[file]!.mimetype.startsWith("text/")).map(({ id }) => id));
    return doubtUnconfirmedDishes(applyDishRules(read), ({ id }) => isText.has(id) || judgements.get(id)?.confirmed === true);
  }

  /** In a 100% vegan place there is nothing to judge. */
  private async judge(uploads: Upload[], copies: MenuCopy[], dishes: ReadDish[], options: MenuAnalysisOptions) {
    const judgements = new Map<string, Judgement>();
    if (options.isVegan) return judgements;
    // The legend may be on another page.
    const legend = copies.map((copy) => copy.legend).filter(Boolean).join(" ");
    await Promise.all(uploads.map(async (upload, file) => {
      const here = dishes.filter((dish) => dish.file === file);
      const [judged, marks] = await Promise.all([
        this.steps.judge(upload, here, legend),
        upload.mimetype === "application/pdf" ? veganMarksInPdf(upload.buffer, here) : [],
      ]);
      judged.forEach((judgement, index) => {
        const dish = here[index]!;
        // The judge takes other icons for the vegan one. The PDF itself can only take a "vegan" away.
        const unmarked = marks[index] === false && judgement.verdict === "vegan" && ![dish.name, dish.section].some(saysVegan);
        judgements.set(dish.id, unmarked ? { verdict: "unknown", onRequest: false, marked: false, unmarked } : { ...judgement, confirmed: marks[index] === true });
      });
    }));
    return judgements;
  }
}

/** The person opens the original, which has all its pages. */
const withOriginalPages = (menu: MenuDraft, pages: number[]): MenuDraft => ({
  ...menu,
  sections: menu.sections.map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item, sourcePage: item.sourcePage && pages[item.sourcePage - 1] })),
  })),
});

/** A website can give the same dish in its text and in a picture. */
function withoutRepeated(dishes: ReadDish[]): ReadDish[] {
  const first = new Map<string, number>();
  return dishes.filter((dish) => {
    const key = `${dishKey(dish.name)}|${dish.price.replace(/[^\d]/g, "")}`;
    const file = first.get(key) ?? dish.file;
    first.set(key, file);
    return file === dish.file;
  });
}

function sectionsOf(
  dishes: ReadDish[],
  uploads: Upload[],
  idOf: (place: string) => string,
  itemOf: (dish: ReadDish) => MenuItem,
  translations?: Map<string, Translation>,
): MenuSection[] {
  const sections = new Map<string, MenuSection>();
  for (const dish of dishes) {
    const key = dishKey(dish.section);
    let section = sections.get(key);
    if (!section) {
      const translation = translations?.get(dish.section);
      section = {
        id: idOf(`section ${key}`),
        name: translation?.name || dish.section || "Menu",
        nameCa: translation?.nameCa || dish.section || "Carta",
        items: [],
      };
      sections.set(key, section);
    }
    // The text of a website has no pages to point to.
    const sourcePage = uploads[dish.file]!.mimetype.startsWith("text/") ? undefined : uploads.length > 1 ? dish.file + 1 : dish.page ?? 1;
    section.items.push({ ...itemOf(dish), sourcePage });
  }
  return [...sections.values()];
}

/** While it is read: as it is on the menu, and without a verdict. */
const asPrinted = (dish: ReadDish): MenuItem => ({
  id: dish.id,
  originalName: dish.name,
  name: dish.name,
  description: dish.text,
  price: dish.price,
  verdict: "unknown",
  reason: "",
  modifications: [],
  checking: true,
});

function finished(dish: ReadDish, judgement: Judgement | undefined, translation: Translation, options: MenuAnalysisOptions): MenuItem {
  const { without, withoutCa, ...names } = translation;
  const item = { ...asPrinted(dish), ...names, checking: undefined };
  if (options.isVegan) return { ...item, verdict: "vegan", ...VEGAN_PLACE };
  const verdict = judgement?.verdict ?? "unknown";
  if (options.isVegetarian && verdict === "non_vegetarian") return { ...item, verdict: "vegetarian", ...VEGETARIAN_PLACE };
  const judged = { ...item, verdict, ...REASONS[judgement?.animalAllergen ? "animalAllergen" : judgement?.unmarked ? "unmarked" : judgement?.marked ? "marked" : verdict] };
  if (!judgement?.onRequest) {
    if (!without || !canSuggest(verdict) || !isPracticalAdaptation(without, item.name, item.description, "vegan")) return judged;
    return { ...judged, modifications: [{ target: "vegan", note: without, noteCa: withoutCa, suggested: true }] };
  }
  const modificationNote = "The menu says that it can be made vegan: ask for it.";
  const modificationNoteCa = "La carta diu que es pot fer vegà: demana-ho.";
  return {
    ...judged,
    modifiableTo: "vegan",
    modificationNote,
    modificationNoteCa,
    modifications: [{ target: "vegan", note: modificationNote, noteCa: modificationNoteCa }],
  };
}
