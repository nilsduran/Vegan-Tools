import { formatTimeRange, readOpeningHours, type OpeningRule } from "@vegan-tools/domain";
import type { Language } from "../i18n";

/**
 * Turns opening hours ("Mo-Su 12:30-16:30, 20:00-23:30; Sa,Su off") into lines a
 * person can read in their language. Anything that is not understood is shown as
 * it came, so nothing is ever hidden.
 */

const WORDS: Record<Language, { days: string[]; everyDay: string; holidays: string; closed: string }> = {
  ca: { days: ["dg.", "dl.", "dt.", "dc.", "dj.", "dv.", "ds."], everyDay: "Cada dia", holidays: "festius", closed: "tancat" },
  en: { days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], everyDay: "Every day", holidays: "holidays", closed: "closed" },
};

function formatRule({ days, holidays, times }: OpeningRule, language: Language): string {
  const words = WORDS[language];
  const named = days.map(([from, to]) => {
    if (from === 1 && to === 0) return words.everyDay;
    return from === to ? words.days[from] : `${words.days[from]}–${words.days[to]}`;
  });
  if (holidays) named.push(words.holidays);
  const label = named.join(", ");
  const hours = times.map((range) => formatTimeRange(range, "–")).join(", ") || words.closed;
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${hours}`;
}

export function formatOpeningHours(raw: string, language: Language): string[] {
  return readOpeningHours(raw).flatMap(({ text, rules }) =>
    !rules || text === "24/7" ? [text] : rules.map((rule) => formatRule(rule, language)),
  );
}
