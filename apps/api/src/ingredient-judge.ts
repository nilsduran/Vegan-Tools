/**
 * @file ingredient-judge.ts
 * @description Judges a typed or database ingredient list with Gemini Decision 2. One call asks what
 * the whole list is and where each ingredient comes from; classifyDecision (packages/domain) turns
 * the answers into the verdict. It replaced the word rules in the scanner (docs/decisions.md).
 */

import { classifyDecision, hasIngredientList, ingredientParts, type Assurance, type Classification } from "@vegan-tools/domain";
import { DailyLimitError } from "./gemini-budget.js";
import { decide, type Question } from "./menu-judge.js";
import { usageCounters } from "./usage-counters.js";

export interface JudgeOptions {
  assurance?: Assurance;
  verifiedVeganClaim?: boolean;
  verifiedVegetarianClaim?: boolean;
}

/** Throws when nobody can judge the list: no key, the daily limit, or Google not answering. */
export type IngredientJudge = (text: string, options?: JudgeOptions) => Promise<Classification>;

const WHOLE: Question = {
  type: "choice",
  instructions: "Is this product suitable for vegans, judging by its ingredient list? It can be in any language. Ignore 'may contain' and trace statements in any language.",
  criteria: {
    slaughter: "At least one ingredient comes from a killed animal: meat, fish, shellfish, their fat, stock or extracts, gelatine, carmine or shellac.",
    secretion: "No ingredient comes from a killed animal, but at least one is milk or made from it, egg, honey, beeswax or lanolin.",
    unsure: "Some ingredient can be of animal or plant origin and the list does not say which, or a word cannot be understood.",
    vegan: "Nothing on the list comes from an animal. Plant products named after animal ones, such as coconut milk or cocoa butter, are not animal.",
  },
};

const PART_OPTIONS = {
  slaughter: "It comes from a killed animal: meat, fish, shellfish, their fat, stock or extracts, gelatine, carmine or shellac.",
  secretion: "An animal produces it: milk or something made from it, egg, honey, beeswax or lanolin.",
  either: "It can be of animal or plant origin, and the list does not say which.",
  plant: "It does not come from an animal. Also when it is not an ingredient.",
};

export const judgeIngredients: IngredientJudge = async (text, options = {}) => {
  // Nothing to ask about.
  if (!hasIngredientList(text)) return classifyDecision(text, { whole: {}, parts: [] }, options);
  if (!process.env.GEMINI_API_KEY) throw new Error("Ingredient checking is not configured.");
  const names = ingredientParts(text);
  const input = [{ type: "text", text: `INGREDIENT LIST OF A PRODUCT:\n${text}` }];
  const questions: Question[] = [WHOLE, ...names.map((name): Question => ({
    type: "choice",
    instructions: `In this ingredient list, where does the ingredient "${name}" come from?`,
    criteria: PART_OPTIONS,
  }))];
  // Lists left without a verdict are counted, to know whether a fallback is worth it (issue 175).
  let answers;
  try {
    answers = await decide(input, questions, "ingredient_judge", false);
    // No answer about the list is no judgement: nothing may make it vegan or keep it for next time.
    if (Object.keys(answers[0] ?? {}).length === 0) throw new Error("Decision 2 did not answer.");
  } catch (error) {
    usageCounters.increment(error instanceof DailyLimitError ? "scanner.judge.over_limit" : "scanner.judge.failed");
    throw error;
  }
  const [whole, ...parts] = answers;
  // An answer that is missing is a doubt, never a vegan product: classifyDecision needs it to be sure.
  return classifyDecision(text, { whole: whole!, parts: names.map((name, index) => ({ name, p: parts[index]! })) }, options);
};
