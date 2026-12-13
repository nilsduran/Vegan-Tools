/**
 * @file external-ratings.ts
 * @description Provisional ratings from external sources, used while Vegan Tools has few reviews of its own.
 * Each source's rating weighs as many reviews as it has votes, up to EXTERNAL_RATING_PRIOR_WEIGHT; a source that
 * publishes a score without votes weighs the maximum. When several sources rate the same venue, their ratings are
 * merged into one weighted that way, and the merge weighs at most EXTERNAL_RATING_PRIOR_WEIGHT reviews too: the
 * more own reviews a venue has, the less it weighs.
 *
 * This module holds no source data, so the web app can use it without bundling the data files: matching a venue
 * against the sources lives in external-rating-sources.ts.
 */

import type { ExternalRating, ExternalRatingSource } from "./schemas.js";

/** How many own reviews an external rating is worth at most when blending. */
export const EXTERNAL_RATING_PRIOR_WEIGHT = 5;

/**
 * BVEG votes are 1–5, but almost every venue averages between 4.45 and 5.0, because voting is open and mostly
 * done by each venue's fans. We spread that range linearly over 4.0–5.0 so that the differences are visible.
 */
const BVEG_RAW_RANGE: readonly [number, number] = [4.45, 5];
const BVEG_TARGET_RANGE: readonly [number, number] = [4, 5];

const round2 = (value: number) => Math.round(value * 100) / 100;

export function rescaleBvegAverage(rawAverage: number): number {
  const [rawMin, rawMax] = BVEG_RAW_RANGE;
  const [targetMin, targetMax] = BVEG_TARGET_RANGE;
  const fraction = (rawAverage - rawMin) / (rawMax - rawMin);
  const clamped = Math.min(1, Math.max(0, fraction));
  return round2(targetMin + clamped * (targetMax - targetMin));
}

/** Mangrove ratings go from 0 to 100, and its clients map 1–5 stars to 0, 25, 50, 75 and 100. */
export function mangroveToStars(rawAverage: number): number {
  return round2(1 + Math.min(100, Math.max(0, rawAverage)) / 25);
}

const NAME_STOPWORDS = new Set([
  "restaurant", "restaurante", "bar", "cafe", "vegan", "vegano", "vegana", "vega", "vegetaria", "vegetariano",
  "vegetarian", "barcelona", "bcn", "the", "la", "el", "les", "els", "de", "del", "plant", "based", "food",
]);

export function nameTokens(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((token) => token && !NAME_STOPWORDS.has(token));
}

function containsSequence(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let start = 0; start + needle.length <= haystack.length; start++) {
    if (needle.every((token, offset) => haystack[start + offset] === token)) return true;
  }
  return false;
}

/** True when two venue names plausibly refer to the same place ("Pötstot" and "Potstotbcn", "Debbys" and "Debby's Good Veggie Food"). */
export function venueNamesMatch(a: string, b: string): boolean {
  const tokensA = nameTokens(a);
  const tokensB = nameTokens(b);
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  if (containsSequence(tokensA, tokensB) || containsSequence(tokensB, tokensA)) return true;
  const compactA = tokensA.join("");
  const compactB = tokensB.join("");
  const [shorter, longer] = compactA.length <= compactB.length ? [compactA, compactB] : [compactB, compactA];
  return shorter.length >= 5 && longer.startsWith(shorter);
}

/** How many own reviews one source's rating is worth: its votes, or the maximum when it publishes none. */
function sourceWeight(source: ExternalRatingSource): number {
  return Math.min(EXTERNAL_RATING_PRIOR_WEIGHT, source.votes ?? EXTERNAL_RATING_PRIOR_WEIGHT);
}

/** One rating from several sources: the mean of their ratings, each weighted as sourceWeight says. */
export function mergeExternalRatings(sources: ExternalRatingSource[]): ExternalRating | undefined {
  const totalWeight = sources.reduce((sum, source) => sum + sourceWeight(source), 0);
  if (sources.length === 0 || totalWeight <= 0) return undefined;
  const rating = sources.reduce((sum, source) => sum + source.rating * sourceWeight(source), 0) / totalWeight;
  return {
    rating: round2(rating),
    weight: Math.min(EXTERNAL_RATING_PRIOR_WEIGHT, totalWeight),
    votes: sources.reduce((sum, source) => sum + (source.votes ?? 0), 0),
    sources,
  };
}

/** How many own reviews an external rating is worth when blending. */
export function externalRatingWeight(external: Pick<ExternalRating, "weight"> | undefined): number {
  return external?.weight ?? 0;
}

/**
 * Combines an external rating with our own reviews. The external rating counts as `priorWeight` reviews.
 * Returns undefined when there is neither.
 */
export function blendRatings(
  externalRating: number | undefined,
  ownAverage: number,
  ownCount: number,
  priorWeight: number = EXTERNAL_RATING_PRIOR_WEIGHT,
): number | undefined {
  const hasOwn = ownCount > 0 && Number.isFinite(ownAverage);
  if (externalRating === undefined || !Number.isFinite(externalRating)) {
    return hasOwn ? ownAverage : undefined;
  }
  if (!hasOwn) return externalRating;
  return (priorWeight * externalRating + ownAverage * ownCount) / (priorWeight + ownCount);
}

/** A rating stays "provisional" while own reviews weigh less than the external rating. */
export function isProvisionalRating(ownCount: number, priorWeight: number = EXTERNAL_RATING_PRIOR_WEIGHT): boolean {
  return ownCount < priorWeight;
}
