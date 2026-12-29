import type { DietVerdict } from "@vegan-tools/domain";
import { localizeGeneratedText } from "../generated-i18n";
import { t, tx, type Language } from "../i18n";

/** The words of `VerdictBadge`. */
export function verdictLabel(verdict: DietVerdict, context: "diet" | "general" = "diet"): string {
  switch (verdict) {
    case "vegan":
      return t("vegan");
    case "probably_vegan":
      return t("probablyVegan");
    case "vegetarian":
      return context === "diet" ? t("vegetarian") : tx("Not vegan");
    case "probably_vegetarian":
      return context === "diet" ? t("probablyVegetarian") : tx("Doubtful");
    case "non_vegetarian":
      return context === "diet" ? t("nonVegetarian") : tx("Not vegan");
    case "unknown":
      return t("unknown");
  }
}

/** The answer to a scan, as a screen reader says it: the band says "Not vegan" and the reason, "Vegetarian". */
export function verdictAnnouncement(verdict: DietVerdict, context: "diet" | "general" = "diet"): string {
  const label = verdictLabel(verdict, context);
  return verdict === "vegetarian" && context === "diet" ? `${tx("Not vegan")}. ${label}` : label;
}

/**
 * The reason under the band, which already says "Not vegan. Vegetarian": "Vegetarian but not
 * vegan: contains Milk, Whey." is left as "Contains milk, whey."
 */
export function reasonUnderBand(reason: string, language: Language): string {
  const text = localizeGeneratedText(reason, language);
  // The API's words for a correction without an explanation: "Vegetarian (no meat or fish)".
  const inBrackets = text.match(/^(?:Vegetarian|Vegetarià) \(([^)]+)\)$/)?.[1];
  if (inBrackets) return `${inBrackets[0]!.toUpperCase()}${inBrackets.slice(1)}.`;
  const match = text.match(/^(?:Vegetarian but not vegan: |Vegetarià però no vegà: )?(contains|conté) ([^.]+\.)$/i);
  if (!match) return text;
  const [, verb, names] = match;
  // Only words: "E120" keeps its capital.
  const lowerCase = names!.split(", ").map((name) => name.replace(/^\p{Lu}(?=\p{Ll})/u, (letter) => letter.toLowerCase()));
  return `${verb![0]!.toUpperCase()}${verb!.slice(1)} ${lowerCase.join(", ")}`;
}
