import type { Language } from "../i18n";

/**
 * Turns an OpenStreetMap `opening_hours` value ("Mo-Su 12:30-16:30, 20:00-23:30;
 * Sa,Su off") into lines a person can read in their language. Anything it does
 * not recognise is shown as it came, so nothing is ever hidden.
 */

const DAY_CODES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su", "PH"] as const;
type DayCode = (typeof DAY_CODES)[number];

const DAY_NAMES: Record<Language, Record<DayCode, string>> = {
  ca: { Mo: "dl.", Tu: "dt.", We: "dc.", Th: "dj.", Fr: "dv.", Sa: "ds.", Su: "dg.", PH: "festius" },
  en: { Mo: "Mon", Tu: "Tue", We: "Wed", Th: "Thu", Fr: "Fri", Sa: "Sat", Su: "Sun", PH: "holidays" },
};

const WORDS: Record<Language, { everyDay: string; closed: string }> = {
  ca: { everyDay: "Cada dia", closed: "tancat" },
  en: { everyDay: "Every day", closed: "closed" },
};

const DAY = `(?:${DAY_CODES.join("|")})`;
const DAYS_THEN_REST = new RegExp(`^(${DAY}(?:\\s*[-,]\\s*${DAY})*)(?:\\s+(.*))?$`);

function formatDays(days: string, language: Language): string {
  const compact = days.replace(/\s+/g, "");
  if (compact === "Mo-Su") return WORDS[language].everyDay;
  return compact
    .split(",")
    .map((part) =>
      part
        .split("-")
        .map((code) => DAY_NAMES[language][code as DayCode] ?? code)
        .join("–"),
    )
    .join(", ");
}

function formatTimes(times: string, language: Language): string {
  if (/^(off|closed)$/i.test(times.trim())) return WORDS[language].closed;
  return times
    .split(",")
    .map((range) => range.trim().replace(/\s*-\s*/g, "–"))
    .join(", ");
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatOpeningHours(raw: string, language: Language): string[] {
  return raw
    .split(/[;\n]/)
    .map((clause) => clause.trim())
    .filter(Boolean)
    .map((clause) => {
      const match = DAYS_THEN_REST.exec(clause);
      if (!match) {
        // Times only ("12:00-22:00") apply to every day; anything else stays as written.
        return /^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}/.test(clause)
          ? `${WORDS[language].everyDay}: ${formatTimes(clause, language)}`
          : clause;
      }
      const [, days = "", times = ""] = match;
      const label = capitalise(formatDays(days, language));
      return times ? `${label}: ${formatTimes(times, language)}` : label;
    });
}
