import type { Language } from "../i18n";

/** «13 des. 2026» or "Dec 13, 2026". In Catalan the browser writes «13 de des. del 2026», too long for a line. */
export function formatShortDate(date: Date, language: Language): string {
  if (language !== "ca") return date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
  return `${date.getDate()} ${date.toLocaleDateString("ca-ES", { month: "short" })} ${date.getFullYear()}`;
}

/** A visit day («20 des.»), with the year when it is not this one. A plain date is a day here, not in UTC. */
export function formatDay(day: string, language: Language): string {
  const date = new Date(day.length === 10 ? `${day}T00:00` : day);
  if (date.getFullYear() !== new Date().getFullYear()) return formatShortDate(date, language);
  if (language !== "ca") return date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
  return `${date.getDate()} ${date.toLocaleDateString("ca-ES", { month: "short" })}`;
}
