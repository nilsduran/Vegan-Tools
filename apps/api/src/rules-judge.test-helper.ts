import { classifyIngredients } from "@vegan-tools/domain";
import type { IngredientJudge } from "./ingredient-judge.js";

/** Stands in for Decision 2 where a test is about what is done with a judged list. */
export const rulesJudge: IngredientJudge = async (text, options) =>
  // The rules do not know the cosmetic name of beeswax; the model does.
  classifyIngredients(text.replace(/cera alba/gi, "beeswax"), options);
