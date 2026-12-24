import type { IngredientFinding } from "@vegan-tools/domain";

export interface IngredientPart {
  text: string;
  marked: boolean;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Splits the ingredient list around the words that were recognised as animal. */
export function markIngredients(text: string, findings: IngredientFinding[]): IngredientPart[] {
  const words = findings
    .filter((finding) => finding.status === "vegetarian" || finding.status === "non_vegetarian")
    .map((finding) => finding.matchedAlias.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (words.length === 0) return [{ text, marked: false }];
  // Whole words only: "llet" must not mark part of "galleta".
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${words.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return text
    .split(pattern)
    .map((part, index) => ({ text: part, marked: index % 2 === 1 }))
    .filter((part) => part.text);
}
