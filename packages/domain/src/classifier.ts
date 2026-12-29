/**
 * @file classifier.ts
 * @description Rule-based ingredient classification engine. It knows the hand-written
 * dictionary plus the Open Food Facts animal lexicon (animal-lexicon.ts); see
 * docs/benchmark-results.md for measured coverage.
 * Performs diacritic/text normalization, regex-based ingredient alias matching,
 * and deterministic diet verdict resolution (vegan, vegetarian, non-vegetarian, unknown).
 */

import { INGREDIENT_DICTIONARY, type IngredientDefinition } from "./ingredient-dictionary.js";
import { FOOTNOTE_MARK, findLikelyMisreadings, scanAnimalTerms, toLexiconTerm, type AnimalTermMatch } from "./animal-lexicon.js";
import { isUncoveredLanguage } from "./label-language.js";
import type {
  Assurance,
  DietVerdict,
  IngredientFinding,
} from "./schemas.js";

export const CLASSIFIER_VERSION = "2026.12.6";

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(FOOTNOTE_MARK, "$1")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/\be[\s-]+(?=\d)/g, "e");
}

function containsAlias(text: string, alias: string): boolean {
  const escaped = normalizeText(alias).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(text);
}

export function lookupIngredients(text: string): IngredientFinding[] {
  const normalized = normalizeText(text);
  return INGREDIENT_DICTIONARY.flatMap((definition): IngredientFinding[] => {
    const searchable = (definition.exclusions ?? []).reduce((value, exclusion) => {
      const escaped = normalizeText(exclusion).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return value.replace(new RegExp(escaped, "gi"), " ");
    }, normalized);
    const aliases = [...definition.aliases].sort((a, b) => b.length - a.length);
    const matchedAlias = aliases.find((alias) => containsAlias(searchable, alias));
    if (!matchedAlias) return [];
    return [{
      id: definition.id,
      name: definition.name,
      matchedAlias,
      status: definition.status,
      reason: definition.reason,
      eNumber: definition.eNumber,
      substitutions: definition.substitutions ?? [],
    }];
  });
}

const containsTerm = (text: string, term: string) => ` ${text} `.includes(` ${term} `);
/** Whole words only: "mousse" does not overlap "ou" (egg). */
const overlaps = (a: string, b: string) => containsTerm(a, b) || containsTerm(b, a);

const MATCH_REASONS: Record<AnimalTermMatch["source"], Record<AnimalTermMatch["status"], string>> = {
  open_food_facts: {
    non_vegetarian: "Open Food Facts lists this as an ingredient from a slaughtered animal.",
    vegetarian: "Open Food Facts lists this as an animal-derived ingredient (dairy, egg or bee product).",
    ambiguous: "",
  },
  hand_written: {
    non_vegetarian: "This is meat, fish, seafood or another product from a slaughtered animal.",
    vegetarian: "This is, or is made with, a dairy, egg or bee product.",
    ambiguous: "This usually has an animal ingredient, although plant-based versions exist.",
  },
};

/**
 * Merges the hand-written dictionary with the Open Food Facts animal lexicon:
 * drops dictionary hits on words that name a plant-based product ("llet" in
 * "llet de coco"), and adds animal terms the dictionary does not know.
 */
function mergeWithAnimalLexicon(text: string, dictionary: IngredientFinding[]): IngredientFinding[] {
  const { matches, shielded } = scanAnimalTerms(text);
  const kept = dictionary.filter((finding) => {
    if (finding.status === "vegan") return true;
    const alias = toLexiconTerm(finding.matchedAlias);
    const namesPlantProduct = shielded.some((term) => overlaps(term, alias));
    return !namesPlantProduct || matches.some(({ term }) => overlaps(term, alias));
  });
  const alreadyFound = (match: AnimalTermMatch) =>
    kept.some((finding) =>
      overlaps(match.term, toLexiconTerm(finding.matchedAlias)) &&
      // "ous de lluç" (roe) says more than the "ous" (egg) inside it.
      !(match.status === "non_vegetarian" && finding.status !== "non_vegetarian"));
  const added = matches
    .filter((match) => !alreadyFound(match))
    .map(({ term, status, source }): IngredientFinding => ({
      id: `${source === "open_food_facts" ? "off" : "menu"}:${term}`,
      name: term.charAt(0).toUpperCase() + term.slice(1),
      matchedAlias: term,
      status,
      reason: MATCH_REASONS[source][status],
      substitutions: [],
    }));
  return [...kept, ...added];
}

/**
 * Words that declare a plant (or synthetic, non-animal) origin for a dual-origin
 * ingredient: "lecitina de gira-sol", "sunflower lecithin", "E471 (palma)",
 * "glicerina vegetal", "vitamin D3 (lichen)". Normalised text, no diacritics.
 */
const PLANT_ORIGIN = new RegExp(
  "(^|[^a-z])(" +
    [
      "sunflower", "gira-?sol", "girasol(e)?", "tournesol", "sonnenblumen\\w*",
      "soy(a|bean)?", "soja", "rapeseed", "colza", "raps\\w*",
      "palm(a|e)?", "coconut", "coco", "kokos\\w*", "maize", "corn", "blat de moro", "maiz",
      "rice", "arros", "arroz", "olive", "oliva", "lichen", "liquen", "flechte",
      "vegetable", "vegetal(s|es)?", "vegetale", "vegetaux", "pflanzlich\\w*",
      "plant(-based)?", "d'origen vegetal", "de origen vegetal", "d'origine vegetale",
    ].join("|") +
    ")([^a-z]|$)",
);

/**
 * True when the ingredient's own entry on the label (between commas) names a
 * plant source. Commas end the entry, so "lecithin, sunflower oil" does not count.
 */
function declaresPlantOrigin(normalizedText: string, alias: string): boolean {
  const needle = normalizeText(alias);
  let from = 0;
  while (true) {
    const index = normalizedText.indexOf(needle, from);
    if (index < 0) return false;
    const start = Math.max(
      normalizedText.lastIndexOf(",", index),
      normalizedText.lastIndexOf(";", index),
      index - 40,
    ) + 1;
    const ends = [",", ";"]
      .map((separator) => normalizedText.indexOf(separator, index + needle.length))
      .filter((position) => position >= 0);
    const end = Math.min(...ends, index + needle.length + 40, normalizedText.length);
    const entry = normalizedText.slice(start, end);
    if (PLANT_ORIGIN.test(entry) && !/(^|[^a-z])animal/.test(entry)) return true;
    from = index + needle.length;
  }
}

/**
 * Dual-origin ingredients whose label states a plant source are not doubtful. Dishes
 * ("flam de coco") are settled in animal-lexicon.ts: a plant flavour does not make them vegan.
 */
function resolveDeclaredPlantOrigins(text: string, findings: IngredientFinding[]): IngredientFinding[] {
  const normalized = normalizeText(text);
  return findings.map((finding) =>
    finding.status === "ambiguous" && !finding.id.startsWith("menu:") && declaresPlantOrigin(normalized, finding.matchedAlias)
      ? {
          ...finding,
          status: "vegan",
          reason: "The label states a plant source for this ingredient.",
        }
      : finding,
  );
}

/** Dictionary aliases (gelatin, casein...) also count as terms a photo may misread. */
const DICTIONARY_TERMS = INGREDIENT_DICTIONARY.flatMap((definition) =>
  definition.status === "non_vegetarian" || definition.status === "vegetarian"
    ? definition.aliases.map((alias) => ({ term: toLexiconTerm(alias), status: definition.status as "non_vegetarian" | "vegetarian" }))
    : [],
);

function misreadingFindings(text: string): IngredientFinding[] {
  return findLikelyMisreadings(text, DICTIONARY_TERMS).map((misreading) => ({
    id: `misread:${misreading.word}`,
    name: misreading.word,
    matchedAlias: misreading.word,
    status: "ambiguous",
    reason: `"${misreading.word}" looks like a misreading of "${misreading.term}", an animal-derived ingredient. Check the label.`,
    substitutions: [],
  }));
}

export function getIngredientDefinition(id: string): IngredientDefinition | undefined {
  return INGREDIENT_DICTIONARY.find((definition) => definition.id === id);
}

export function splitTraces(text: string): { ingredients: string; traces: string[] } {
  // Nothing may follow the captured list: a condition after it makes long runs of spaces very slow.
  const tracePattern =
    /(?:may (?:also )?contain(?: traces of)?|traces? of|manufactured (?:in a facility|on equipment)[^.:;]*|made in a (?:factory|facility)[^.:;]*|packed in a facility[^.:;]*|pot contenir(?: traces de)?|traces? de|(?:elaborat|fabricat|envasat) en una (?:fàbrica|línia|instal·lació)[^.:;]*|puede contener(?: trazas de)?|trazas? (?:de|posibles)|posibles trazas de|fabricado en[^.:;]*|kann (?:produktionsbedingt )?spuren (?:enthalten )?von|kann(?=[^.;]{0,300}\benthalten)|pr[ée]sence (?:possible|[ée]ventuelle) d[e']|spuren von|hergestellt in einem betrieb[^.:;]*|peut (?:aussi |également |éventuellement )?contenir(?: des traces d[e'])?|traces? (?:d[e']|éventuelles d[e'])|fabriqué dans un atelier[^.:;]*|pode (?:também )?conter(?: (?:vest[ií]gios|tra[cç]os) d[eo])?|pu[oò] contenere(?: tracce di)?|tracce di)((?:\([^()]*\)|[^.;()])*)/gi;
  const traces: string[] = [];
  const ingredients = text.replace(tracePattern, (full, captured: string) => {
    const value = (captured.replace(/^[:\s]+/, "") || full)
      .trim()
      .replace(/\benthalten$/i, "")
      .trim();
    if (value) traces.push(value);
    return " ";
  });
  return { ingredients, traces };
}

export interface Classification {
  verdict: DietVerdict;
  reason: string;
  matchedIngredients: string[];
  findings: IngredientFinding[];
  classifierVersion: string;
  traces: string[];
  definitive: boolean;
  assurance: Assurance;
}

function result(
  verdict: DietVerdict,
  reason: string,
  findings: IngredientFinding[],
  traces: string[],
  assurance: Assurance,
  definitive: boolean,
): Classification {
  return {
    verdict,
    reason,
    findings,
    matchedIngredients: findings.map((finding) => finding.name),
    classifierVersion: CLASSIFIER_VERSION,
    traces,
    assurance,
    definitive,
  };
}

export function classifyIngredients(
  text: string,
  options: {
    assurance?: Assurance;
    verifiedVeganClaim?: boolean;
    verifiedVegetarianClaim?: boolean;
    /** Text read from a photo: words that look like misread animal ingredients become doubtful. */
    fromPhoto?: boolean;
  } = {},
): Classification {
  const { ingredients, traces } = splitTraces(text);
  const assurance = options.assurance ?? "unverified";
  const trusted = ["certified", "manufacturer", "label_based"].includes(assurance);
  const meaningfulText = ingredients
    .replace(/ingredients?|ingredientes?|zutaten|ingr[eé]dients?|ingredienti|composici[oó]|[:\s,.;()[\]{}-]/gi, "")
    .trim();

  if (meaningfulText.length < 2) {
    return result(
      "unknown",
      "No readable ingredient list was provided.",
      [],
      traces,
      assurance,
      false,
    );
  }

  const findings = resolveDeclaredPlantOrigins(
    ingredients,
    mergeWithAnimalLexicon(ingredients, lookupIngredients(ingredients)),
  );
  if (options.fromPhoto) findings.push(...misreadingFindings(ingredients));
  const nonVegetarian = findings.filter((finding) => finding.status === "non_vegetarian");
  const vegetarian = findings.filter((finding) => finding.status === "vegetarian");
  const ambiguous = findings.filter((finding) => finding.status === "ambiguous");

  if (nonVegetarian.length > 0) {
    return result(
      "non_vegetarian",
      `Contains ${nonVegetarian.map((finding) => finding.name).join(", ")}.`,
      [...nonVegetarian, ...vegetarian, ...ambiguous],
      traces,
      assurance,
      trusted,
    );
  }

  if (vegetarian.length > 0) {
    if (options.verifiedVeganClaim && trusted) {
      return result(
        "unknown",
        "The vegan claim conflicts with animal-derived ingredients on the label. Check the current package.",
        vegetarian,
        traces,
        assurance,
        false,
      );
    }
    return result(
      "vegetarian",
      `Vegetarian but not vegan: contains ${vegetarian.map((finding) => finding.name).join(", ")}.`,
      [...vegetarian, ...ambiguous],
      traces,
      assurance,
      trusted,
    );
  }

  if (options.verifiedVeganClaim && trusted) {
    return result(
      "vegan",
      ambiguous.length > 0
        ? "A trusted vegan claim resolves ingredients whose origin would otherwise be ambiguous."
        : "A trusted source confirms the vegan claim and no conflicting ingredient was found.",
      ambiguous,
      traces,
      assurance,
      true,
    );
  }

  if (options.verifiedVegetarianClaim && trusted) {
    return result(
      "vegetarian",
      "A trusted source confirms that the product is vegetarian, but not that it is vegan.",
      ambiguous,
      traces,
      assurance,
      true,
    );
  }

  if (ambiguous.length > 0) {
    return result(
      "probably_vegetarian",
      `No clearly non-vegetarian ingredient was found, but the origin of ${ambiguous.map((finding) => finding.name).join(", ")} needs confirmation.`,
      ambiguous,
      traces,
      assurance,
      false,
    );
  }

  if (isUncoveredLanguage(ingredients)) {
    return result(
      "unknown",
      "The ingredient list is in a language that cannot be checked yet.",
      findings,
      traces,
      assurance,
      false,
    );
  }

  // Recognising nothing is not evidence of anything: the dictionary is small, so
  // an unmatched list (e.g. "Schweinefleisch, Speck") must never become a
  // definitive "vegan". Only a trusted vegan claim, handled above, can do that.
  return result(
    "probably_vegan",
    "No animal-derived ingredient was recognised, but not every ingredient on the list could be verified.",
    findings.filter((finding) => finding.status === "vegan"),
    traces,
    assurance,
    false,
  );
}
