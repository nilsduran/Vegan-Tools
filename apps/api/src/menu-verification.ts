/**
 * @file menu-verification.ts
 * @description Second look at the dishes a menu analysis calls vegan, where a mistake
 * hurts most (a vegan eating animal products). It can only lower a verdict, never
 * raise it.
 *
 * 1. Rules (free, deterministic): the dish name and description go through the
 *    ingredient classifier; "amb formatge" or "pernil" in a "vegan" dish lowers it.
 * 2. AI review of only those dishes: animal ingredients that this kind of dish
 *    usually hides (meat stock in risotto, butter in pastry, egg in fresh pasta,
 *    fish sauce in pad thai). "Possible" keeps the dish as probably vegan with
 *    something to ask; "likely" takes it out of the vegan group.
 *
 * Skipped for 100% vegan venues, where the venue itself is the evidence. The doubts that depend on
 * what is known about the place are added each time a menu is shown (doubtVagueDishes, doubtAnimalDishes).
 */

import { classifyIngredients, scanAnimalTerms, type DietVerdict, type IngredientFinding, type MenuDraft, type MenuItem, type MenuSection } from "@vegan-tools/domain";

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

/** "Vegan", "vegà", "vegana"... said of the dish itself, not of a version that has to be asked for. */
export function saysVegan(text: string): boolean {
  const words = plain(text).replace(/\b(?:not|no|non) vega\w*|\bvega\w* (?:option|version|opcio|opcion)\w*|\b(?:opcio|opcion|versio|version)\w* vega\w*/g, " ");
  return /\bvega(?:n|ns|na|nas|no|nos|nes)?\b|\bplant.based\b/.test(words);
}

/** The AI's own words for a mark on the menu. "No animal ingredient is listed" is not one. */
const SAYS_THERE_IS_A_MARK = /\bmarked\b|\blabell?ed\b|\bvegan (?:symbol|icon|mark|label|section|menu)\b|\b(?:listed|identified|indicated|described) (?:as|under|among) (?:a |the )?(?:100% )?(?:vegan|plant.based)|\bexplicitly (?:\w+ ){0,4}vegan\b|\bmenu (?:says|states|names|calls|identifies|indicates|lists) (?:\S+ ){0,6}(?:vegan|plant.based)/;

/** Whether the menu itself says that the dish is vegan: in its text, with a mark next to it, or in the title of its section. */
function isMarkedVegan(item: MenuItem, section: MenuSection): boolean {
  return [item.originalName, item.name, item.description, section.name, section.nameCa ?? ""].some(saysVegan)
    || SAYS_THERE_IS_A_MARK.test(plain(item.reason));
}

function saysTooLittle(item: MenuItem, section: MenuSection): boolean {
  const name = wordsOf(item.originalName || item.name);
  return name.some((word) => NEEDS_MORE_THAN_ITS_NAME.has(word))
    && [...name, ...wordsOf(item.description)].every((word) => NEEDS_MORE_THAN_ITS_NAME.has(word) || SAYS_NOTHING.has(word))
    && !isMarkedVegan(item, section);
}

const OFTEN_ANIMAL = {
  reason: "This kind of dish often has something of animal origin, and the menu does not say that this one is vegan: ask the staff.",
  reasonCa: "Aquesta mena de plat sovint porta algun ingredient d'origen animal, i la carta no diu que aquest sigui vegà: pregunta-ho al personal.",
};

const dishText = (item: MenuItem) => [item.originalName, item.name, item.description].filter(Boolean).join(". ");

const ANIMAL: IngredientFinding["status"][] = ["non_vegetarian", "vegetarian"];
const animalsIn = (text: string) =>
  classifyIngredients(text, { assurance: "unverified" }).findings.filter((finding) => ANIMAL.includes(finding.status));

const CALLS_ITSELF_VEGGIE = /\b(?:veggies?|vega|vegan\w*|vegetal\w*|vegetarian\w*)\b/;
/** It has the word butter, but it is in chocolate and says nothing of the butter in the name. */
const COCOA_BUTTER = /\b(?:cacau|cacao|cocoa|kakao)\b/;

/** The plant version can be asked for, or added: it does not say what the dish has. */
const IS_AN_ALTERNATIVE = /\b(?:option|version|opcio|opcion|alternativ|available|disponib|instead|replac|swap|substitu|sustitu|chang|canvi|cambi|choose|choice of|tria|elige|escull|extra|add|afeg|anad|suplement|supplement|request|deman|pide)\w*|\b(?:or|o|also|tambe|tambien|can be|pot ser|puede ser)\b|\+/;

/**
 * The animal words of a name that the description explains as a plant version: "Nutter Butter" with almond
 * butter, or "Pollo BBQ Veggie" with vegan chicken. None, when the description has something animal too.
 */
function explainedByDescription(item: MenuItem, animals: IngredientFinding[]): IngredientFinding[] {
  if (!item.description || IS_AN_ALTERNATIVE.test(plain(item.description)) || animalsIn(item.description).length > 0) return [];
  const plantVersions = scanAnimalTerms(item.description).shielded.filter((term) => !COCOA_BUTTER.test(term));
  const isVeggieMeat = CALLS_ITSELF_VEGGIE.test(plain(`${item.originalName} ${item.name}`))
    && plantVersions.some((term) => animalsIn(term).some(({ status }) => status === "non_vegetarian"));
  return animals.filter(({ matchedAlias, status }) =>
    (isVeggieMeat && status === "non_vegetarian")
    || plantVersions.some((term) => term === plain(matchedAlias) || term.endsWith(` ${plain(matchedAlias)}`)));
}

/** "Fals seitons", "mock duck": the word that follows is what it imitates. A French "faux filet" is beef. */
const IMITATION = /(?<!\p{L})(?:fals|falsos|falsa|falses|falso|falsas|mock|faux(?!\s+filets?)|fake)\s+\p{L}+/giu;

function lowerByRules(item: MenuItem): MenuItem {
  const found = animalsIn(dishText(item));
  const explained = found.length > 0 ? explainedByDescription(item, found) : [];
  const animals = found.filter((finding) => !explained.includes(finding));
  // Only "probably": fake crab is often made with fish.
  if (animals.length > 0 && animalsIn(dishText(item).replace(IMITATION, " ")).length === 0) {
    return { ...item, verdict: "probably_vegan", ...OFTEN_ANIMAL };
  }
  const slaughter = animals.filter((finding) => finding.status === "non_vegetarian");
  const secretion = animals.filter((finding) => finding.status === "vegetarian");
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
  return item;
}

/** The first look alone. It is free, so saved menus go through it again each time they are read (shared-menu.ts). */
export function applyDishRules(menu: MenuDraft): MenuDraft {
  return {
    ...menu,
    sections: menu.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => (VEGAN_GROUP.includes(item.verdict) ? lowerByRules(item) : item)),
    })),
  };
}

/** Croquettes, pad thai: they usually have something of animal origin, though their name does not say it. */
const isOftenAnimal = (item: MenuItem) =>
  classifyIngredients(dishText(item), { assurance: "unverified" }).findings.some((finding) => finding.status === "ambiguous");

/**
 * The dishes that often have something animal and are called vegan with nothing but the judge's word: it takes
 * other small icons for the vegan one. `isConfirmed` says which ones have their mark found in the file.
 */
export function doubtUnconfirmedDishes(menu: MenuDraft, isConfirmed: (item: MenuItem) => boolean): MenuDraft {
  return {
    ...menu,
    sections: menu.sections.map((section) => ({
      ...section,
      items: section.items.map((item) =>
        item.verdict === "vegan" && !isConfirmed(item) && isOftenAnimal(item)
          && ![item.originalName, item.description, section.name, section.nameCa ?? ""].some(saysVegan)
          ? {
              ...item,
              verdict: "unknown" as const,
              reason: "This kind of dish often has something of animal origin, and it could not be confirmed that the menu marks it as vegan: ask the staff.",
              reasonCa: "Aquesta mena de plat sovint porta algun ingredient d'origen animal, i no s'ha pogut confirmar que la carta el marqui com a vegà: pregunta-ho al personal.",
            }
          : item),
    })),
  };
}

function doubtVagueDish(item: MenuItem, section: MenuSection): MenuItem {
  if (saysTooLittle(item, section)) {
    return {
      ...item,
      verdict: "unknown",
      reason: "This dish is often made with meat, fish or their stock, and the menu does not say what it has: ask the staff.",
      reasonCa: "Aquest plat sovint porta carn, peix o el seu brou, i la carta no diu què té: pregunta-ho al personal.",
    };
  }
  if (item.verdict !== "vegan" || isMarkedVegan(item, section)) return item;
  if (isOftenAnimal(item)) {
    return {
      ...item,
      verdict: "probably_vegan",
      ...OFTEN_ANIMAL,
    };
  }
  return item;
}

/**
 * The dishes called vegan whose name says too little ("Paella"), or that usually have dairy, egg or stock
 * (croquettes, risotto), when the menu does not say that they are vegan. For places that are not 100% vegan,
 * nor listed as such: there, a brownie is vegan. So it is applied when the menu is shown, not when it is read.
 */
export function doubtVagueDishes(sections: MenuSection[]): MenuSection[] {
  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) => (VEGAN_GROUP.includes(item.verdict) ? doubtVagueDish(item, section) : item)),
  }));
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
