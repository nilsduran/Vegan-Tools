/**
 * @file animal-lexicon.ts
 * @description Finds animal-derived ingredient names using a multilingual lexicon
 * generated from the Open Food Facts taxonomy (scripts/build-animal-lexicon.mjs).
 * It widens the coverage of the hand-written dictionary: fish species, cured
 * meats, cheeses, and German and Italian terms. Catalan and Spanish menu words
 * come from menu-terms.ts.
 */

import lexiconData from "./data/animal-lexicon.json" with { type: "json" };
import { INGREDIENT_DICTIONARY } from "./ingredient-dictionary.js";
import {
  MENU_PLANT_FILLINGS,
  MENU_PLANT_TERMS,
  MENU_TERM_GROUPS,
  type MenuTermGroup,
  type PlantReading,
} from "./menu-terms.js";

export interface AnimalTermMatch {
  term: string;
  /** "ambiguous": a dish that usually carries an animal ingredient, but not always. */
  status: "non_vegetarian" | "vegetarian" | "ambiguous";
  source: "open_food_facts" | "hand_written";
}

/** "cacao1", "lait2": the mark of a footnote ("1 organic"). Not "e471", "b12" or a misread "ge1atine". */
export const FOOTNOTE_MARK = /(?<![a-z0-9])([a-z]{3,})\d(?![a-z0-9])/g;

const lexicon = lexiconData as { n: string[]; v: string[]; s: string[] };
const nonVegetarianTerms = new Set(lexicon.n);
const vegetarianTerms = new Set(lexicon.v);
const MAX_WORDS = 5;

// Dictionary words are scanned too, so their plurals ("fuets") and plant-based
// namesakes ("sobrassada vegana") are read like the rest.
const handWrittenTerms = new Map<string, Omit<MenuTermGroup, "terms">>();
for (const { aliases, status } of INGREDIENT_DICTIONARY) {
  if (status !== "non_vegetarian" && status !== "vegetarian") continue;
  for (const alias of aliases) handWrittenTerms.set(toLexiconTerm(alias), { status, plantReading: "qualifier" });
}
for (const { terms, ...known } of MENU_TERM_GROUPS) {
  for (const term of terms) handWrittenTerms.set(toLexiconTerm(term), known);
}
const shieldTerms = new Set([...lexicon.s, ...MENU_PLANT_TERMS.map(toLexiconTerm)]);

// "vegan cheese", "carn vegetal", "pflanzliche Wurst": the animal word names a plant-based product.
const VEGAN_WORDS = [
  "vegan", "vegana", "vegano", "vegans", "veganes", "veganas", "veganos", "vegane", "veganer", "vega",
  "vegani", "veganen", "veganem", "vegetalien", "vegetaliens", "vegetalienne", "vegetaliennes", "plant",
];
const VEGAN_QUALIFIERS = new Set([
  ...VEGAN_WORDS,
  "vegetal", "vegetals", "vegetale", "vegetali", "vegetales", "vegetaux", "vegetais",
  "pflanzlich", "pflanzliche", "pflanzlicher", "pflanzliches",
]);

// "llet de civada", "peanut butter", "burro di cacao": plant milks, butters and creams.
const PLANT_QUALIFIERS = new Set([
  "soja", "soy", "soya", "soia",
  "civada", "avena", "oat", "oats", "avoine", "hafer",
  "ametlla", "ametlles", "almendra", "almendras", "almond", "almonds", "amande", "amandes", "mandel", "mandorla", "mandorle",
  "coco", "coconut", "cocco", "kokos",
  "arros", "arroz", "rice", "riz", "riso", "reis",
  "cacau", "cacao", "cocoa", "kakao",
  "cacauet", "cacauets", "cacahuete", "cacahuetes", "peanut", "peanuts", "arachide", "arachidi", "cacahuet", "erdnuss",
  "avellana", "avellanes", "avellanas", "hazelnut", "noisette", "noisettes", "nocciola", "nocciole", "haselnuss",
  "anacard", "anacards", "anacardo", "anacardos", "cashew", "cashews", "cajou",
  "amendoa", "amendoas", "amendoim", "aveia", "avela", "avelas", "caju",
  "karite", "shea", "espelta", "spelt", "epeautre", "pesol", "pesols", "pea", "guisante",
]);

// "carn de soja", "soy meat": meat words that name a plant protein.
const MEAT_ANALOGUE_QUALIFIERS = new Set(["soja", "soy", "soya", "soia", "seitan", "tofu"]);

const veganWords = new Set(VEGAN_WORDS);
const dairyQualifiers = new Set([...VEGAN_QUALIFIERS, ...PLANT_QUALIFIERS]);
const meatQualifiers = new Set([...VEGAN_QUALIFIERS, ...MEAT_ANALOGUE_QUALIFIERS]);
const plantFillings = new Set(MENU_PLANT_FILLINGS.map(toLexiconTerm));

/** They can come next to the name of the cheese: "vegan feta cheese", "queso feta vegano". */
const CHEESE_WORDS = new Set(["cheese", "queso", "formatge", "fromage", "formaggio", "queijo"]);

const CONNECTORS = new Set(["de", "d", "di", "of", "du", "des", "aus"]);

export interface AnimalTermScan {
  /** Animal-derived terms found in the text. */
  matches: AnimalTermMatch[];
  /** Animal words that turned out to name a plant-based product ("llet" in "llet de coco"). */
  shielded: string[];
}

interface KnownTerm extends Omit<AnimalTermMatch, "term"> {
  plantReading: PlantReading;
  milkAnimal?: boolean;
}

const OFF_NON_VEGETARIAN: KnownTerm = { status: "non_vegetarian", plantReading: "qualifier", source: "open_food_facts" };
const OFF_VEGETARIAN: KnownTerm = { status: "vegetarian", plantReading: "qualifier", source: "open_food_facts" };

function lookUp(term: string): KnownTerm | undefined {
  const handWritten = handWrittenTerms.get(term);
  if (handWritten) return { ...handWritten, source: "hand_written" };
  if (nonVegetarianTerms.has(term)) return OFF_NON_VEGETARIAN;
  if (vegetarianTerms.has(term)) return OFF_VEGETARIAN;
  return undefined;
}

// The taxonomy mostly lists singulars: "honeys", "cheeses", it "vongole", "formaggi",
// ca "tonyines" (tonyina), "vaques" (vaca), "llagostins" (llagostí), "peixos" (peix).
// Short words are left alone ("Eis" is not "Ei").
function findPlural(token: string): KnownTerm | undefined {
  if (token.length < 5) return undefined;
  const stem = token.slice(0, -1);
  if (token.endsWith("s")) {
    const root = token.slice(0, -2);
    const candidates = [stem];
    if (token.endsWith("es")) candidates.push(root, `${root}a`, `${root.replace(/qu$/, "c").replace(/gu$/, "g")}a`);
    // Not "melós" (tender), which is not the plural of "mel" (honey).
    if (/[no]s$/.test(token) && root.length >= 4) candidates.push(root);
    return candidates.map(lookUp).find(Boolean);
  }
  // Italian plurals. Hand-written words are Catalan and Spanish: "torri" is not a "torró".
  const italian = token.endsWith("e") ? [`${stem}a`] : token.endsWith("i") ? [`${stem}o`, `${stem}e`, `${token}o`] : [];
  return italian.map(lookUp).find((known) => known?.source === "open_food_facts");
}

// German compounds are open-ended ("Leberwurst", "Putenschinken"); the taxonomy
// cannot list them all. "Fruchtfleisch" and "Tomatenfleisch" are fruit pulp.
const GERMAN_MEAT_SUFFIX = /(?:fleisch|wurst|wurstchen|schinken)$/;
const GERMAN_PLANT_PART = /frucht|tomate|soja|veg|tofu|seitan|pflanz|kokos|gemuse|weizen|erbsen|oliven|kurbis/;
function isGermanMeatCompound(token: string): boolean {
  return token.length > 7 && GERMAN_MEAT_SUFFIX.test(token) && !GERMAN_PLANT_PART.test(token);
}

function normalizeTokens(segment: string): string[] {
  // Bare numbers are percentages ("iogurt 100% vegetal"); they carry no ingredient.
  return segment.split(/[^a-z0-9]+/).filter((token) => token && !/^\d+$/.test(token));
}

function toSegments(text: string): string[][] {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/ß/g, "ss")
    .replace(FOOTNOTE_MARK, "$1")
    // Ingredient separators: a term never spans two ingredients.
    .split(/[,;:()[\]{}./•|*\n]+/)
    .map(normalizeTokens)
    .filter((tokens) => tokens.length > 0);
}

/** "vegan coconut feta" before the word cheese, or "feta vegano" after it: only a vegan word counts, not "almond". */
function isVeganCheeseName(tokens: string[], cheese: number): boolean {
  return [-1, 1].some((step) => {
    let index = cheese + step;
    while (tokens[index] !== undefined && (PLANT_QUALIFIERS.has(tokens[index]!) || lookUp(tokens[index]!)?.status === "vegetarian")) index += step;
    return veganWords.has(tokens[index] ?? "");
  });
}

function isPlantBased(tokens: string[], start: number, end: number, known: KnownTerm): boolean {
  const qualifiers =
    known.plantReading === "vegan_word" ? veganWords : known.status === "vegetarian" ? dairyQualifiers : meatQualifiers;
  const isQualifier = (token: string | undefined) => token !== undefined && qualifiers.has(token);
  // "plant-based meat": skip over "based".
  const before = tokens[start - 1] === "based" ? tokens[start - 2] : tokens[start - 1];
  // "estofat de", "pastís de": the listed word brings its own connector.
  if (CONNECTORS.has(tokens[end - 1]!)) end -= 1;
  const after = tokens[end];
  if (isQualifier(before) || isQualifier(after)) return true;
  if (end - start === 1 && CHEESE_WORDS.has(tokens[start]!) && isVeganCheeseName(tokens, start)) return true;
  if (after === undefined || !CONNECTORS.has(after)) return false;
  const material = tokens[end + 1];
  if (isQualifier(material)) return true;
  if (known.plantReading === "filling" && material !== undefined && plantFillings.has(material)) return true;
  // "truita de patates vegana": the vegan word closes the name of the dish.
  return veganWords.has(tokens[end + 2] ?? "");
}

/**
 * Animal only when it is the whole ingredient: Portuguese "polvo" is octopus, but
 * Spanish "cacao en polvo" is powder.
 */
const WHOLE_ENTRY_TERMS = new Set(["polvo"]);

export function scanAnimalTerms(text: string): AnimalTermScan {
  const matches = new Map<string, AnimalTermMatch>();
  const shielded = new Set<string>();
  const milkAnimals: string[] = [];
  for (const tokens of toSegments(text)) {
    if (tokens.length === 1 && WHOLE_ENTRY_TERMS.has(tokens[0]!)) {
      matches.set(tokens[0]!, { term: tokens[0]!, status: "non_vegetarian", source: "hand_written" });
      continue;
    }
    let index = 0;
    while (index < tokens.length) {
      let consumed = 1;
      // Longest match first, so "cocoa butter" wins over "butter".
      for (let length = Math.min(MAX_WORDS, tokens.length - index); length >= 1; length--) {
        const term = tokens.slice(index, index + length).join(" ");
        if (shieldTerms.has(term)) {
          shielded.add(term);
          consumed = length;
          break;
        }
        const known = lookUp(term) ??
          (length === 1
            ? findPlural(term) ?? (isGermanMeatCompound(term) ? OFF_NON_VEGETARIAN : undefined)
            : undefined);
        if (!known) continue;
        if (isPlantBased(tokens, index, index + length, known)) {
          shielded.add(term);
        } else {
          matches.set(term, { term, status: known.status, source: known.source });
          if (known.milkAnimal) milkAnimals.push(term);
        }
        consumed = length;
        break;
      }
      index += consumed;
    }
  }
  // "llet de vaca", "queso de mezcla (vaca, cabra y oveja)": dairy, not beef.
  if ([...matches.values()].some(({ status }) => status === "vegetarian")) {
    for (const term of milkAnimals) matches.delete(term);
  }
  return { matches: [...matches.values()], shielded: [...shielded] };
}

export function findAnimalTerms(text: string): AnimalTermMatch[] {
  return scanAnimalTerms(text).matches;
}

/** Normalises a term the same way the lexicon is stored: plain tokens joined by spaces. */
export function toLexiconTerm(value: string): string {
  return toSegments(value).map((tokens) => tokens.join(" ")).join(" ");
}

export interface LikelyMisreading {
  /** The word as read from the photo. */
  word: string;
  /** The animal ingredient it is one or two letters away from. */
  term: string;
  status: AnimalTermMatch["status"];
}

const CONFUSABLE = [new Set(["i", "l", "1", "t", "j", "f"]), new Set(["c", "e", "o", "0"]), new Set(["u", "v"]), new Set(["n", "h"])];

function confusable(a: string, b: string): boolean {
  return CONFUSABLE.some((group) => group.has(a) && group.has(b));
}

/**
 * Whether `word` is `term` with one typical OCR reading error: a dropped letter, a
 * doubled letter, two swapped neighbours, "rn" read for "m", or one visually
 * confusable letter (l/i/1/t, c/e/o, u/v, n/h). Unlike plain edit distance this
 * ignores real words a letter apart ("boisson"/"poisson", "frisch"/"fisch").
 */
export function isOcrLikeVariant(word: string, term: string): boolean {
  if (word === term) return false;
  if (word.length === term.length - 1) {
    for (let i = 0; i < term.length; i += 1) if (term.slice(0, i) + term.slice(i + 1) === word) return true;
    return false;
  }
  if (word.length === term.length + 1) {
    for (let i = 1; i < word.length; i += 1) {
      if (word[i] === word[i - 1] && word.slice(0, i) + word.slice(i + 1) === term) return true;
    }
    return word.replace("rn", "m") === term;
  }
  if (word.length !== term.length) return false;
  const diffs: number[] = [];
  for (let i = 0; i < word.length; i += 1) if (word[i] !== term[i]) diffs.push(i);
  if (diffs.length === 1) return confusable(word[diffs[0]!]!, term[diffs[0]!]!);
  if (diffs.length === 2 && diffs[1] === diffs[0]! + 1) {
    return word[diffs[0]!] === term[diffs[1]!] && word[diffs[1]!] === term[diffs[0]!];
  }
  return false;
}

/** Real words in label languages that are one OCR-like error away from an animal term. */
const REAL_WORD_COLLISIONS = new Set(["roggen"]);

type LabelTerm = Pick<AnimalTermMatch, "term" | "status">;
let singleWordTerms: LabelTerm[] | undefined;

/**
 * Words from a photographed label that look like a misread animal ingredient
 * ("gelatna", "lactosse", "beurrre"): long words (6+ letters) one typical OCR error
 * away from a known single-word term (isOcrLikeVariant). Words that are themselves
 * known (animal, plant-shield or vegan qualifier) are never reported. Only for OCR
 * text: typed text does not have reading errors.
 */
export function findLikelyMisreadings(text: string, extraTerms: LabelTerm[] = []): LikelyMisreading[] {
  singleWordTerms ??= [
    ...lexicon.n.filter((term) => !term.includes(" ")).map((term) => ({ term, status: "non_vegetarian" as const })),
    ...lexicon.v.filter((term) => !term.includes(" ")).map((term) => ({ term, status: "vegetarian" as const })),
  ];
  const candidates = [...singleWordTerms, ...extraTerms.filter((entry) => !entry.term.includes(" "))]
    .filter((entry) => entry.term.length >= 5);
  const found = new Map<string, LikelyMisreading>();
  for (const tokens of toSegments(text)) {
    for (const word of tokens) {
      if (word.length < 6 || found.has(word)) continue;
      if (lookUp(word) || findPlural(word) || shieldTerms.has(word)) continue;
      if (VEGAN_QUALIFIERS.has(word) || PLANT_QUALIFIERS.has(word) || REAL_WORD_COLLISIONS.has(word)) continue;
      for (const entry of candidates) {
        if (Math.abs(entry.term.length - word.length) > 1) continue;
        if (isOcrLikeVariant(word, entry.term)) {
          found.set(word, { word, term: entry.term, status: entry.status });
          break;
        }
      }
    }
  }
  return [...found.values()];
}
