import type { Language } from "../i18n";

/** One decimal, with the comma or the point of the language: 4,9 or 4.9. */
export function formatRating(value: number, language: Language): string {
  return value.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Every rating there is, from half a leaf to five. */
export const RATING_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

/** Both ends are in it. */
export interface RatingRange {
  min: number;
  max: number;
}

export function toRatingStep(value: number): number {
  return Math.min(Math.max(Math.round(value * 2) / 2, 0.5), 5);
}

/** With every rating in it, a range filters nothing. */
export function toRange(one: number, other: number): RatingRange | undefined {
  const range = { min: Math.min(one, other), max: Math.max(one, other) };
  return range.min === 0.5 && range.max === 5 ? undefined : range;
}

export function formatRange({ min, max }: RatingRange, language: Language): string {
  return min === max ? formatRating(min, language) : `${formatRating(min, language)} – ${formatRating(max, language)}`;
}
