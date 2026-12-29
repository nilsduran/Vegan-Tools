/**
 * @file decision.ts
 * @description Verdict of a typed or database ingredient list from the answers of Gemini Decision 2:
 * one question about the whole list and one about each ingredient, all in one call
 * (apps/api/src/ingredient-judge.ts). The model answers with probabilities, not with text.
 *
 * The verdict comes from the whole list. The ingredients say what to underline: judging by them
 * alone called 2 of 21 plant products vegan (docs/decisions.md, 29 December 2026).
 */

import { CLASSIFIER_VERSION, splitTraces, type Classification } from "./classifier.js";
import { READING_REASONS } from "./label-reading.js";
import type { Assurance, DietVerdict, IngredientFinding, IngredientStatus } from "./schemas.js";

export type Probabilities = Record<string, number>;

export interface DecisionAnswers {
  /** Options: slaughter, secretion, unsure, vegan. */
  whole: Probabilities;
  /** Options: slaughter, secretion, either, plant. */
  parts: Array<{ name: string; p: Probabilities }>;
}

export const UNCHECKED_REASON = "The ingredients could not be checked right now. Try again in a while.";

/** A request takes 200 questions. */
const MAX_PARTS = 150;
const MAX_PART_LENGTH = 100;
const HEADING = /^(?:ingredients?|ingredientes|ingr[eé]dients|ingredienti|zutaten|composici[oó]n?|składniki|inhaltsstoffe)$/i;

/**
 * Line by line: a list in several languages has one per line, and the "may contain" of one
 * must not swallow the next.
 */
function splitLines(text: string): { ingredients: string[]; traces: string[] } {
  const lines = text.split(/[\r\n]+/).map(splitTraces);
  return { ingredients: lines.map((line) => line.ingredients), traces: lines.flatMap((line) => line.traces) };
}

/** A list split into its ingredients, in any language. */
export function ingredientParts(text: string): string[] {
  const names = splitLines(text).ingredients
    .flatMap((line) => line.split(/[,;()[\]{}•·、，（）]|\.\s|\s[-–]\s|:/))
    .map((name) => name.replace(/[*_"]|\d+(?:[.,]\d+)?\s*%/g, "").replace(/\.$/, "").trim())
    .filter((name) => !HEADING.test(name) && /\p{L}{2}|\bE\s?\d{3}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name));
  return [...new Set(names.map((name) => name.slice(0, MAX_PART_LENGTH)))].slice(0, MAX_PARTS);
}

/** Whether there is a list to ask about. */
export const hasIngredientList = (text: string) => ingredientParts(text).length > 0;

function classification(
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

/** A list that nobody has judged: never a positive answer. */
export function uncheckedList(text: string, assurance: Assurance = "unverified"): Classification {
  return classification("unknown", UNCHECKED_REASON, [], splitLines(text).traces, assurance, false);
}

function toFinding(name: string, status: IngredientStatus): IngredientFinding {
  return {
    id: `part:${name.toLowerCase()}`,
    name: name.charAt(0).toUpperCase() + name.slice(1),
    matchedAlias: name,
    status,
    reason: READING_REASONS[status] ?? "",
    substitutions: [],
  };
}

export function classifyDecision(
  text: string,
  answers: DecisionAnswers,
  options: { assurance?: Assurance; verifiedVeganClaim?: boolean; verifiedVegetarianClaim?: boolean } = {},
): Classification {
  const { traces } = splitLines(text);
  const assurance = options.assurance ?? "unverified";
  const trusted = ["certified", "manufacturer", "label_based"].includes(assurance);
  if (!hasIngredientList(text)) {
    return classification("unknown", "No readable ingredient list was provided.", [], traces, assurance, false);
  }

  const chance = (p: Probabilities, option: string) => p[option] ?? 0;
  const flesh: IngredientFinding[] = [];
  const animalProducts: IngredientFinding[] = [];
  const either: IngredientFinding[] = [];
  for (const { name, p } of answers.parts) {
    if (chance(p, "slaughter") + chance(p, "secretion") >= 0.5) {
      if (chance(p, "slaughter") >= chance(p, "secretion")) flesh.push(toFinding(name, "non_vegetarian"));
      else animalProducts.push(toFinding(name, "vegetarian"));
    } else if (chance(p, "either") >= 0.5) either.push(toFinding(name, "ambiguous"));
  }
  const names = (findings: IngredientFinding[]) => findings.map((finding) => finding.name).join(", ");
  const { whole } = answers;
  const wholeAnimal = chance(whole, "slaughter") + chance(whole, "secretion") >= 0.5;

  if (flesh.length > 0 || (wholeAnimal && chance(whole, "slaughter") > chance(whole, "secretion"))) {
    return classification(
      "non_vegetarian",
      flesh.length > 0 ? `Contains ${names(flesh)}.` : READING_REASONS.non_vegetarian!,
      [...flesh, ...animalProducts, ...either],
      traces,
      assurance,
      trusted,
    );
  }
  if (animalProducts.length > 0 || wholeAnimal) {
    if (options.verifiedVeganClaim && trusted) {
      return classification("unknown", "The vegan claim conflicts with animal-derived ingredients on the label. Check the current package.", animalProducts, traces, assurance, false);
    }
    return classification(
      "vegetarian",
      animalProducts.length > 0 ? `Vegetarian but not vegan: contains ${names(animalProducts)}.` : READING_REASONS.vegetarian!,
      [...animalProducts, ...either],
      traces,
      assurance,
      trusted,
    );
  }
  if (options.verifiedVeganClaim && trusted) {
    return classification("vegan", "A trusted source confirms the vegan claim and no conflicting ingredient was found.", either, traces, assurance, true);
  }
  if (options.verifiedVegetarianClaim && trusted) {
    return classification("vegetarian", "A trusted source confirms that the product is vegetarian, but not that it is vegan.", either, traces, assurance, true);
  }
  if (chance(whole, "vegan") >= 0.7) {
    return classification("probably_vegan", "No animal-derived ingredient was recognised, but not every ingredient on the list could be verified.", [], traces, assurance, false);
  }
  if (either.length > 0 || chance(whole, "unsure") >= 0.5) {
    return classification(
      "probably_vegetarian",
      either.length > 0
        ? `No clearly non-vegetarian ingredient was found, but the origin of ${names(either)} needs confirmation.`
        : READING_REASONS.ambiguous!,
      either,
      traces,
      assurance,
      false,
    );
  }
  return classification("unknown", "Some words could not be understood. Check them on the label.", [], traces, assurance, false);
}
