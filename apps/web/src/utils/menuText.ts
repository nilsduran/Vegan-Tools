/** The name and the description of a dish in the language of the app. */
import type { MenuItem } from "@vegan-tools/domain";
import { localizeGeneratedText } from "../generated-i18n";
import type { Language } from "../i18n";

export function displayItemName(item: MenuItem, fallbackName: string, language: Language) {
  return language === "ca" && item.nameCa?.trim() ? item.nameCa.trim() : localizeGeneratedText(fallbackName, language);
}

export function displayItemDescription(item: MenuItem, fallbackDescription: string, language: Language) {
  return language === "ca" && item.descriptionCa?.trim()
    ? item.descriptionCa.trim()
    : localizeGeneratedText(fallbackDescription, language);
}
