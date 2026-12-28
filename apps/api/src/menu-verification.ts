/**
 * @file menu-verification.ts
 * @description Second look at the dishes a menu analysis calls vegan, where a mistake
 * hurts most (a vegan eating animal products). It can only lower a verdict, never
 * raise it.
 *
 * 1. Rules (free, deterministic): the dish name and description go through the
 *    ingredient classifier; "amb formatge" or "pernil" in a "vegan" dish lowers it.
 *    A dish that only says "Paella" or "Brou" says too little to be called vegan.
 * 2. AI review of only those dishes: animal ingredients that this kind of dish
 *    usually hides (meat stock in risotto, butter in pastry, egg in fresh pasta,
 *    fish sauce in pad thai). "Possible" keeps the dish as probably vegan with
 *    something to ask; "likely" takes it out of the vegan group.
 *
 * Skipped for 100% vegan venues, where the venue itself is the evidence.
 */

import { classifyIngredients, type DietVerdict, type MenuDraft, type MenuItem, type MenuSection } from "@vegan-tools/domain";

export interface DishToReview {
  id: string;
  name: string;
  description: string;
}

export interface DishReview {
  id: string;
  risk: "none" | "possible" | "likely";
  /** The animal ingredient at risk, in English. */
  ingredient?: string;
  /** slaughter: meat, fish, stock, gelatine; secretion: dairy, egg, honey. */
  kind?: "slaughter" | "secretion";
  reason?: string;
  reasonCa?: string;
}

export type DishReviewer = (dishes: DishToReview[]) => Promise<DishReview[]>;

const VEGAN_GROUP: DietVerdict[] = ["vegan", "probably_vegan"];

/** Usually made with meat, fish or their stock. Alone they do not say which; the lexicon cannot list them, because "paella" is also a pan. */
const NEEDS_MORE_THAN_ITS_NAME = new Set(["paella", "paelles", "paellas", "brou", "caldo", "broth", "stock", "bouillon", "brodo"]);
/** Words that can come with them without saying what they are made with. */
const SAYS_NOTHING = new Set(
  `a al amb con de del dels di dia day el en for i la las les los of our per para the y
  casa casolà casolana casero casera house homemade home made nostre nostra nuestro nuestra traditional tradicional
  calent caliente hot tassa taza cup bol bowl ració ración portion serving served
  mínim mínimo minimum min persona persones personas person persons people pers pax preu precio price`
    .split(/\s+/).map(plain),
);

function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

const wordsOf = (text: string): string[] => plain(text).match(/\p{L}+/gu) ?? [];

/** Whether the menu itself says that the dish is vegan: with a mark next to it, or in the title of its section. */
function isMarkedVegan(item: MenuItem, section: MenuSection): boolean {
  return /\bvega(?:n|\b)|plant.based/.test(plain(`${section.name} ${section.nameCa ?? ""}`))
    || /\b(marked|marks|labell?ed|symbol|legend|icon|indicat|explicit)/.test(plain(item.reason));
}

function saysTooLittle(item: MenuItem, section: MenuSection): boolean {
  const name = wordsOf(item.originalName || item.name);
  return name.some((word) => NEEDS_MORE_THAN_ITS_NAME.has(word))
    && [...name, ...wordsOf(item.description)].every((word) => NEEDS_MORE_THAN_ITS_NAME.has(word) || SAYS_NOTHING.has(word))
    && !isMarkedVegan(item, section);
}

function lowerByRules(item: MenuItem, section: MenuSection): MenuItem {
  const text = [item.originalName, item.name, item.description].filter(Boolean).join(". ");
  const analysis = classifyIngredients(text, { assurance: "unverified" });
  const slaughter = analysis.findings.filter((finding) => finding.status === "non_vegetarian");
  const secretion = analysis.findings.filter((finding) => finding.status === "vegetarian");
  if (slaughter.length > 0) {
    const names = slaughter.map((finding) => finding.name).join(", ");
    return {
      ...item,
      verdict: "non_vegetarian",
      reason: `The dish description mentions ${names}.`,
      reasonCa: `La descripció del plat esmenta ${names}.`,
    };
  }
  if (secretion.length > 0) {
    const names = secretion.map((finding) => finding.name).join(", ");
    return {
      ...item,
      verdict: "vegetarian",
      reason: `The dish description mentions ${names}.`,
      reasonCa: `La descripció del plat esmenta ${names}.`,
    };
  }
  if (saysTooLittle(item, section)) {
    return {
      ...item,
      verdict: "unknown",
      reason: "This dish is often made with meat, fish or their stock, and the menu does not say what it has: ask the staff.",
      reasonCa: "Aquest plat sovint porta carn, peix o el seu brou, i la carta no diu què té: pregunta-ho al personal.",
    };
  }
  return item;
}

/** The first look alone. It is free, so saved menus go through it again each time they are read (shared-menu.ts). */
export function applyDishRules(menu: MenuDraft): MenuDraft {
  return {
    ...menu,
    sections: menu.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => (VEGAN_GROUP.includes(item.verdict) ? lowerByRules(item, section) : item)),
    })),
  };
}

const HAS_ANIMAL: DietVerdict[] = ["non_vegetarian", "vegetarian", "probably_vegetarian"];

/**
 * In a place that is listed as 100% vegan but is not one of the curated ones, a dish that sounds like
 * meat or cheese may be a vegan version, or the listing may be wrong: the app says that it is not sure.
 * No dish becomes vegan because of the listing.
 */
export function doubtAnimalDishes(sections: MenuSection[]): MenuSection[] {
  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      HAS_ANIMAL.includes(item.verdict)
        ? {
            ...item,
            verdict: "unknown" as const,
            reason: "This place is listed as 100% vegan, but this dish sounds like it has animal ingredients: ask the staff.",
            reasonCa: "El local consta com a 100 % vegà, però aquest plat sembla que porta ingredients animals: pregunta-ho al personal.",
          }
        : item),
  }));
}

function lowerByReview(item: MenuItem, review: DishReview | undefined): MenuItem {
  if (!review || review.risk === "none") return item;
  const ingredient = review.ingredient?.trim() || "an animal-derived ingredient";
  const reason = review.reason?.trim() || `This kind of dish is often made with ${ingredient}: ask the staff.`;
  const reasonCa = review.reasonCa?.trim() || `Aquest tipus de plat sovint porta ${ingredient}: pregunta-ho al personal.`;
  if (review.risk === "possible") {
    return { ...item, verdict: "probably_vegan", reason, reasonCa };
  }
  return {
    ...item,
    verdict: review.kind === "secretion" ? "probably_vegetarian" : "unknown",
    reason,
    reasonCa,
  };
}

/** Dishes in one question. With more, the answer can stop halfway. */
const REVIEW_BATCH = 80;

/** Reviews every dish of a long menu. What one failed question leaves out does not lose the others. */
export async function reviewInBatches(dishes: DishToReview[], review: DishReviewer): Promise<DishReview[]> {
  const batches: DishToReview[][] = [];
  for (let start = 0; start < dishes.length; start += REVIEW_BATCH) batches.push(dishes.slice(start, start + REVIEW_BATCH));
  const answers = await Promise.allSettled(batches.map((batch) => review(batch)));
  return answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
}

export async function verifyVeganDishes(
  menu: MenuDraft,
  options: { isVegan?: boolean; review?: DishReviewer } = {},
): Promise<MenuDraft> {
  if (options.isVegan) return menu;

  let { sections } = applyDishRules(menu);

  const toReview = sections
    .flatMap((section) => section.items)
    .filter((item) => VEGAN_GROUP.includes(item.verdict))
    .map((item) => ({ id: item.id, name: item.originalName || item.name, description: item.description }));

  if (toReview.length > 0 && options.review) {
    try {
      const reviews = await options.review(toReview);
      const byId = new Map(reviews.map((review) => [review.id, review]));
      sections = sections.map((section) => ({
        ...section,
        items: section.items.map((item) => (VEGAN_GROUP.includes(item.verdict) ? lowerByReview(item, byId.get(item.id)) : item)),
      }));
    } catch {
      // The review is a safety net: without it the rule check above still applies.
    }
  }
  return { ...menu, sections };
}
