/**
 * @file opening-hours.ts
 * @description The only reader of opening hours. It takes what OpenStreetMap, a website or a person
 * writes ("Mo-Fr 13:00-16:00, 20:00-23:30; Su off", "De dilluns a divendres de 13 h a 16 h",
 * "Daily 11:30 AM - 10:30 PM") and either understands all of it or says that it does not:
 * half-read hours would show an open place as closed.
 */

const DAY_CODES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;
const DAY_MINUTES = 24 * 60;

/** Minutes since midnight. An end after 24:00 is on the next day. */
export type TimeRange = readonly [start: number, end: number];
/** 0 is Sunday. A single day starts and ends on itself. */
export type DayRange = readonly [from: number, to: number];

export interface OpeningRule {
  days: DayRange[];
  /** It also speaks of public holidays. */
  holidays: boolean;
  /** Empty: closed. */
  times: TimeRange[];
}

/** One of the parts between semicolons: its rules, or none when it is not understood. */
export interface OpeningClause {
  text: string;
  rules?: OpeningRule[];
}

// "do" (domingo, but Donnerstag) and "m" (martes, but Monday) are left out: they mean different days.
const DAY_WORDS: Record<string, number> = {};
[
  "su sun sunday dg diumenge dom domingo d",
  "mo mon monday dl dilluns lu lun lunes l",
  "tu tue tues tuesday dt dimarts ma mar martes",
  "we wed wednesday dc dimecres mi mie miercoles x",
  "th thu thur thurs thursday dj dijous ju jue jueves j",
  "fr fri friday dv divendres vi vie viernes v",
  "sa sat saturday ds dissabte sab sabado s",
].forEach((words, day) => words.split(" ").forEach((word) => (DAY_WORDS[word] = day)));

/** Said in several words, or with a plural of their own. In the order they are replaced. */
const PHRASES: [RegExp, string][] = [
  [/\b([ap])\.\s?m\b\.?/g, "$1m"],
  [/\b(?:public ?holidays?|bank holidays?|holidays?|festius?|festivos?)\b/g, "ph"],
  [/\b(?:caps? de setmana|fin(?:es)? de semana|weekends?)\b/g, "sa-su"],
  [/\b(?:weekdays|(?:dies )?feiners|(?:dias )?laborables)\b/g, "mo-fr"],
  [/\b(?:every ?day|all days|daily|tots els dies|cada dia|diariament|todos los dias|a diario|diario|tots)\b/g, "mo-su"],
  [/\b(?:closed|tancats?|cerrados?)\b/g, "off"],
  [/\b(?:to|a|al|fins a|hasta|until)\b/g, "-"],
  [/\b(?:and|i|y)\b|[&/]/g, ","],
  [/\b(?:from|de|del|des de|desde|els|los|the|les|las)\b/g, " "],
];

type Token = { day: number } | { time: number; meridiem: boolean } | "ph" | "off" | "-" | ",";

const TIME = /^(\d{1,2})(?:(?:[:.]|\s?h\s?)(\d{2})(?::\d{2})?)?(?:\s?(am|pm)\b|\s?h(?:rs|oras|ores)?\b)?/;

function readTime(match: RegExpExecArray): number | undefined {
  // "13" alone could be anything: a time says its minutes, "h", "am" or "pm".
  if (/^\d+$/.test(match[0])) return undefined;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (minutes > 59) return undefined;
  if (match[3]) {
    if (hours < 1 || hours > 12) return undefined;
    hours = (hours % 12) + (match[3] === "pm" ? 12 : 0);
  }
  return hours * 60 + minutes;
}

function tokensOf(clause: string): Token[] | undefined {
  let rest = clause.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[‐-―−]/g, "-");
  for (const [phrase, code] of PHRASES) rest = rest.replace(phrase, code);

  const tokens: Token[] = [];
  while ((rest = rest.trimStart())) {
    let length = 1;
    if (rest[0] === "-" || rest[0] === ",") {
      tokens.push(rest[0]);
    } else if (/^\d/.test(rest)) {
      const match = TIME.exec(rest)!;
      const time = readTime(match);
      if (time === undefined || /^[\d:.]/.test(rest.slice(match[0].length))) return undefined;
      tokens.push({ time, meridiem: Boolean(match[3]) });
      length = match[0].length;
    } else {
      // "Dl.", "Mon:" and "Fridays" are the day too.
      const word = /^([a-z]+)[.:]*/.exec(rest);
      if (!word) return undefined;
      const name = word[1]!;
      const day = DAY_WORDS[name] ?? (name.length > 5 ? DAY_WORDS[name.replace(/s$/, "")] : undefined);
      if (name === "ph" || name === "off") tokens.push(name);
      else if (day !== undefined) tokens.push({ day });
      else return undefined;
      length = word[0].length;
    }
    rest = rest.slice(length);
  }
  return tokens;
}

function readClause(clause: string): OpeningRule[] | undefined {
  if (/^(?:24\/7|open)$/i.test(clause)) return [{ days: [[1, 0]], holidays: false, times: [[0, DAY_MINUTES]] }];
  const tokens = tokensOf(clause);
  if (!tokens?.length) return undefined;

  let at = 0;
  const isDay = (token: Token | undefined) => token === "ph" || (typeof token === "object" && "day" in token);
  const isTime = (token: Token | undefined) => typeof token === "object" && "time" in token;

  const readDays = (): Pick<OpeningRule, "days" | "holidays"> | undefined => {
    const days: DayRange[] = [];
    let holidays = false;
    while (isDay(tokens[at])) {
      const from = tokens[at++]!;
      if (from === "ph") {
        holidays = true;
      } else {
        const first = (from as { day: number }).day;
        let last = first;
        if (tokens[at] === "-") {
          const to = tokens[at + 1];
          if (typeof to !== "object" || !("day" in to) || to.day === first) return undefined;
          last = to.day;
          at += 2;
        }
        days.push([first, last]);
      }
      if (tokens[at] !== ",") break;
      // "Mo, Tu 12:00-16:00", but also "Mo, 12:00-16:00".
      at++;
    }
    return { days, holidays };
  };

  const readTimes = (): TimeRange[] | undefined => {
    const times: TimeRange[] = [];
    while (isTime(tokens[at])) {
      const from = tokens[at] as { time: number; meridiem: boolean };
      const to = tokens[at + 2];
      if (tokens[at + 1] !== "-" || typeof to !== "object" || !("time" in to)) return undefined;
      // "11:30 - 10:30 pm" does not say whether it opens in the morning.
      if (from.meridiem !== to.meridiem) return undefined;
      const start = from.time;
      // "18:00-26:00" and "18:00-02:00" are the same.
      const end = to.time < start ? to.time + DAY_MINUTES : to.time;
      if (start >= DAY_MINUTES || end === start || to.time > 30 * 60 || end - start > DAY_MINUTES) return undefined;
      times.push([start, end]);
      at += 3;
      if (tokens[at] === "," && isTime(tokens[at + 1])) at++;
    }
    return times.length ? times : undefined;
  };

  const rules: OpeningRule[] = [];
  while (at < tokens.length) {
    if (rules.length && tokens[at] === ",") at++;
    if (tokens[at] === "off") {
      // "Tancat dilluns". On its own, it is always closed.
      at++;
      if (at === tokens.length && !rules.length) return [{ days: [[1, 0]], holidays: false, times: [] }];
      if (!isDay(tokens[at])) return undefined;
      const days = readDays();
      if (!days) return undefined;
      rules.push({ ...days, times: [] });
      if (isTime(tokens[at]) || tokens[at] === "off") return undefined;
    } else if (isDay(tokens[at])) {
      const days = readDays();
      if (!days) return undefined;
      if (tokens[at] === "off") {
        at++;
        rules.push({ ...days, times: [] });
      } else {
        const times = readTimes();
        if (!times) return undefined;
        rules.push({ ...days, times });
      }
    } else {
      // Times without days are for every day, if nothing else is said.
      const times = rules.length ? undefined : readTimes();
      if (!times || at < tokens.length) return undefined;
      rules.push({ days: [[1, 0]], holidays: false, times });
    }
  }
  return rules;
}

/** Each part of some opening hours, in the order they are written. */
export function readOpeningHours(text: string): OpeningClause[] {
  return text
    .split(/[;\n]|(?<!\|)\|(?!\|)/)
    .map((clause) => clause.trim())
    .filter(Boolean)
    .map((clause) => ({ text: clause, rules: readClause(clause) }));
}

interface Week {
  /** From Sunday. A day nobody speaks of is missing. */
  days: (TimeRange[] | undefined)[];
  holidays?: TimeRange[];
}

const overlaps = (a: readonly TimeRange[], b: readonly TimeRange[]) =>
  a.some(([start, end]) => b.some(([otherStart, otherEnd]) => start < otherEnd && otherStart < end));

/**
 * "Mo-Su 10:00-20:00; Su 11:00-15:00" replaces Sunday, as OpenStreetMap says. Hours that do not
 * overlap are added instead: many write lunch and dinner as two rules.
 */
function combine(before: TimeRange[] | undefined, times: TimeRange[]): TimeRange[] {
  const kept = before && times.length && !overlaps(before, times) ? before : [];
  return [...kept, ...times].sort((a, b) => a[0] - b[0]);
}

function weekOf(text: string): Week | undefined {
  const week: Week = { days: Array.from({ length: 7 }, () => undefined) };
  const clauses = readOpeningHours(text);
  for (const { text: clause, rules } of clauses) {
    if (!rules) return undefined;
    // Which days would these be for, next to others that do say it?
    if (clauses.length > 1 && /^\d/.test(clause)) return undefined;
    for (const { days, holidays, times } of rules) {
      if (overlapsItself(times)) return undefined;
      const spoken = new Set<number>();
      for (const [from, to] of days) {
        for (let day = from; ; day = (day + 1) % 7) {
          spoken.add(day);
          if (day === to) break;
        }
      }
      for (const day of spoken) week.days[day] = combine(week.days[day], times);
      if (holidays) week.holidays = combine(week.holidays, times);
    }
  }
  return week.holidays || week.days.some(Boolean) ? week : undefined;
}

const overlapsItself = (times: readonly TimeRange[]) =>
  times.some((range, index) => overlaps([range], times.slice(index + 1)));

/** "20:00-02:00": past midnight, the hour of the next day. */
export function formatTimeRange([start, end]: TimeRange, dash = "-"): string {
  const clock = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  return `${clock(start)}${dash}${clock(end > DAY_MINUTES ? end - DAY_MINUTES : end)}`;
}

/** The same hours as OpenStreetMap writes them, or nothing if any part is not understood. */
export function normalizeOpeningHours(text: string): string | undefined {
  const week = weekOf(text);
  if (!week) return undefined;
  const written = (times: TimeRange[]) => times.map((range) => formatTimeRange(range)).join(",") || "off";

  const daysByHours = new Map<string, number[]>();
  MONDAY_FIRST.forEach((day, position) => {
    const times = week.days[day];
    if (times) daysByHours.set(written(times), [...(daysByHours.get(written(times)) ?? []), position]);
  });
  if (!week.holidays && daysByHours.get("00:00-24:00")?.length === 7) return "24/7";

  const rules = [...daysByHours].map(([hours, positions]) => {
    const runs: [number, number][] = [];
    for (const position of positions) {
      const run = runs.at(-1);
      if (run && run[1] === position - 1) run[1] = position;
      else runs.push([position, position]);
    }
    const code = (position: number) => DAY_CODES[MONDAY_FIRST[position]!];
    const days = runs.map(([from, to]) => (from === to ? code(from) : `${code(from)}-${code(to)}`));
    return `${days.join(",")} ${hours}`;
  });
  if (week.holidays) rules.push(`PH ${written(week.holidays)}`);
  return rules.join("; ").replace(/,(?=\d)/g, ", ");
}

/** Whether these hours say something of each day of the week, by its name. */
export function coversWholeWeek(text: string): boolean {
  return !/^\s*\d/.test(text) && Boolean(weekOf(text)?.days.every(Boolean));
}

/** Whether it is open now. Unknown if any part of the hours is not understood. */
export function evaluateOpeningHours(
  openingHoursStr?: string,
  currentDate: Date = new Date(),
): boolean | undefined {
  const week = openingHoursStr ? weekOf(openingHoursStr) : undefined;
  // Only the holidays: nothing is known of an ordinary day.
  if (!week?.days.some(Boolean)) return undefined;

  const today = currentDate.getDay();
  const now = currentDate.getHours() * 60 + currentDate.getMinutes();
  const isWithin = (times: TimeRange[] | undefined, minute: number) =>
    Boolean(times?.some(([start, end]) => minute >= start && minute <= end));
  // Last night's hours may go on past midnight.
  return isWithin(week.days[today], now) || isWithin(week.days[(today + 6) % 7]?.filter(([, end]) => end > DAY_MINUTES), now + DAY_MINUTES);
}
