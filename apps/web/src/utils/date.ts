import type { Language } from "../i18n";

/** «13 des. 2026» or "Dec 13, 2026". In Catalan the browser writes «13 de des. del 2026», too long for a line. */
export function formatShortDate(date: Date, language: Language): string {
  if (language !== "ca") return date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
  return `${date.getDate()} ${date.toLocaleDateString("ca-ES", { month: "short" })} ${date.getFullYear()}`;
}
