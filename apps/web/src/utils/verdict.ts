import type { DietVerdict } from "@vegan-tools/domain";
import { t, tx } from "../i18n";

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
