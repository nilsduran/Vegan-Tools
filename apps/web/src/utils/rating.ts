import type { Language } from "../i18n";

/** One decimal, with the comma or the point of the language: 4,9 or 4.9. */
export function formatRating(value: number, language: Language): string {
  return value.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
