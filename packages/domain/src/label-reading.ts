/**
 * @file label-reading.ts
 * @description Verdict of a photographed ingredient label. The AI that reads the photo also says
 * which ingredients are animal, and the rules (classifier.ts) check the same text:
 *
 * - an animal ingredient found by the AI: not vegan;
 * - found only by the rules: "unknown", naming the word ("butter beans" are not butter);
 * - words the AI did not understand: "unknown";
 * - additives of either origin (E471): the rules decide, the AI doubts too much about them.
 *
 * Neither can say "vegan" alone. Measured in docs/benchmark-results.md.
 *
 * Some labels cannot be copied (Gemini refuses to repeat published texts). Then there are only the
 * words the AI picked out, and the answer is an animal ingredient or "unknown" (classifyLabelWords).
 */

import { toLexiconTerm } from "./animal-lexicon.js";
import { classifyIngredients, splitTraces, type Classification } from "./classifier.js";
import { isUncoveredLanguage } from "./label-language.js";
import type { Assurance, IngredientFinding, IngredientStatus, LabelReading, ScanSubject } from "./schemas.js";

export const READING_REASONS: Partial<Record<IngredientStatus, string>> = {
  non_vegetarian: "This is meat, fish, seafood or another product from a slaughtered animal.",
  vegetarian: "This is, or is made with, a dairy, egg or bee product.",
  ambiguous: "It can be of animal or plant origin, and the label does not say which.",
};

/** Letters and numbers only, in any alphabet. */
const plain = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function toFinding(word: string, status: IngredientStatus): IngredientFinding {
  // The reasons list names between commas and end in a full stop.
  const name = word.replace(/[.,;:\s]+/g, " ").trim();
  return {
    id: `label:${plain(word)}`,
    name: name.charAt(0).toUpperCase() + name.slice(1),
    matchedAlias: word,
    status,
    reason: READING_REASONS[status] ?? "",
    substitutions: [],
  };
}

export const LABEL_NOT_COPIED = "This label could not be read in full. Scan the barcode or type the ingredients.";

/**
 * Whether the rules judge a food or cosmetic by the list read from a photo or a page. Their reason
 * is one of ours, in English; without a list, the model writes it in the person's language.
 */
export function isJudgedByList(subject: ScanSubject, ingredientsText: string | undefined): ingredientsText is string {
  return (subject === "food" || subject === "cosmetic") && (ingredientsText?.split(/[,;]/).length ?? 0) >= 3;
}

const names = (findings: IngredientFinding[]) => findings.map((finding) => finding.name).join(", ");

/** The verdict of a list read from a photo; without a `reading`, that of the rules alone. */
export function classifyLabel(
  text: string,
  reading?: LabelReading,
  assurance: Assurance = "label_based",
): Classification {
  const rules = classifyIngredients(text, { assurance, fromPhoto: reading !== undefined });
  if (!reading || rules.reason === "No readable ingredient list was provided.") return rules;

  const { ingredients, traces } = splitTraces(text);
  const asRead = plain(text) === plain(reading.text);
  const listed = ` ${plain(ingredients)} `;
  const traced = ` ${plain(traces.join(" "))} `;
  /** Once the text is corrected, only the words that are still in it count. */
  const applies = (word: string) => {
    const term = plain(word);
    if (!term) return false;
    // Substring and not whole word: Japanese has no spaces.
    if (listed.includes(term)) return true;
    return asRead && !traced.includes(term);
  };
  const read = (words: string[], status: IngredientStatus) => {
    const unique = new Map(words.filter(applies).map((word) => [plain(word), word]));
    return [...unique.values()].map((word) => toFinding(word, status));
  };

  const animal = [...read(reading.slaughter, "non_vegetarian"), ...read(reading.secretion, "vegetarian")];
  const isAnimal = ({ status }: IngredientFinding) => status === "non_vegetarian" || status === "vegetarian";
  const fromRules = rules.findings.filter(isAnimal);

  if (animal.length > 0 || (fromRules.length > 0 && !asRead)) {
    // The same ingredient, unless one of the two takes it more seriously.
    const known = (finding: IngredientFinding) =>
      fromRules.some((rule) =>
        ` ${toLexiconTerm(finding.matchedAlias)} `.includes(` ${toLexiconTerm(rule.matchedAlias)} `) &&
        !(finding.status === "non_vegetarian" && rule.status === "vegetarian"));
    const all = [...fromRules, ...animal.filter((finding) => !known(finding))];
    const slaughter = all.filter((finding) => finding.status === "non_vegetarian");
    const rest = rules.findings.filter((finding) => finding.status === "ambiguous");
    return {
      ...rules,
      ...(slaughter.length > 0
        ? { verdict: "non_vegetarian", reason: `Contains ${names(slaughter)}.` }
        : { verdict: "vegetarian", reason: `Vegetarian but not vegan: contains ${names(all)}.` }),
      findings: [...slaughter, ...all.filter((finding) => finding.status === "vegetarian"), ...rest],
      matchedIngredients: [...all, ...rest].map((finding) => finding.name),
      definitive: assurance === "label_based",
    };
  }

  const unsettled = (verdict: "unknown" | "probably_vegetarian", reason: string, findings: IngredientFinding[]): Classification => ({
    ...rules,
    verdict,
    reason,
    findings,
    matchedIngredients: findings.map((finding) => finding.name),
    definitive: false,
  });

  if (fromRules.length > 0) {
    return unsettled(
      "unknown",
      `Check this on the label: ${names(fromRules)}. It is usually of animal origin, but here it may be plant-based.`,
      rules.findings.map((finding) => (isAnimal(finding) ? { ...finding, status: "ambiguous" } : finding)),
    );
  }
  const notUnderstood = read(reading.unknown, "ambiguous");
  if (notUnderstood.length > 0) {
    return unsettled(
      "unknown",
      `Some words could not be understood: ${names(notUnderstood)}. Check them on the label.`,
      rules.findings,
    );
  }
  if (rules.verdict === "unknown" && asRead && isUncoveredLanguage(ingredients)) {
    // The rules cannot read this language, so here the doubts of the AI count too.
    const unsure = read(reading.unsure, "ambiguous");
    if (unsure.length > 0) {
      return unsettled(
        "probably_vegetarian",
        `No clearly non-vegetarian ingredient was found, but the origin of ${names(unsure)} needs confirmation.`,
        unsure,
      );
    }
    return {
      ...rules,
      verdict: "probably_vegan",
      reason: "No animal-derived ingredient was recognised, but not every ingredient on the list could be verified.",
    };
  }
  return rules;
}

/** The verdict when the list itself could not be copied: never a positive one. */
export function classifyLabelWords(words: Omit<LabelReading, "text">): Classification {
  const text = [...words.slaughter, ...words.secretion, ...words.unsure, ...words.unknown].join(", ");
  const result = classifyLabel(text, { ...words, text });
  if (result.verdict === "non_vegetarian" || result.verdict === "vegetarian") return result;
  return { ...result, verdict: "unknown", reason: LABEL_NOT_COPIED, definitive: false };
}
