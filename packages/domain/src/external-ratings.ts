/**
 * @file external-ratings.ts
 * @description Provisional ratings from external sources, used while Vegan Tools has few reviews of its own.
 * When several sources rate the same venue, their ratings are merged into one, weighted by votes.
 * The merged rating counts as at most EXTERNAL_RATING_PRIOR_WEIGHT reviews: the more own reviews a venue has,
 * the less it weighs.
 */

import type { ExternalRating, ExternalRatingSource } from "./schemas.js";
import bvegBarcelona from "./data/external-ratings/bveg-barcelona.json" with { type: "json" };
import mangroveVegan from "./data/external-ratings/mangrove-vegan.json" with { type: "json" };

/** How many own reviews an external rating is worth at most when blending. */
export const EXTERNAL_RATING_PRIOR_WEIGHT = 5;

/** Maximum distance between our venue and the source's venue for a match on a similar name. */
const MATCH_RADIUS_METERS = 150;

/**
 * Another branch of the same venue (Vrutal and Desoriente have one in the Eixample and one in Poblenou):
 * an identical name within the same city counts too.
 */
const SAME_BRAND_RADIUS_METERS = 10_000;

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

interface SourceFile {
  source: string;
  sourceName: string;
  sourceUrl: string;
  capturedAt: string;
  licenseUrl?: string;
  venues: Array<{ name: string; latitude: number; longitude: number; sourceUrl?: string; points: number; voters: number }>;
}

interface ExternalVenue {
  name: string;
  latitude: number;
  longitude: number;
  rating: ExternalRatingSource;
}

function loadSource(file: SourceFile, toStars: (rawAverage: number) => number): ExternalVenue[] {
  return file.venues
    .filter((venue) => venue.voters > 0)
    .map((venue) => {
      const rawAverage = venue.points / venue.voters;
      return {
        name: venue.name,
        latitude: venue.latitude,
        longitude: venue.longitude,
        rating: {
          source: file.source,
          sourceName: file.sourceName,
          sourceUrl: venue.sourceUrl ?? file.sourceUrl,
          ...(file.licenseUrl ? { licenseUrl: file.licenseUrl } : {}),
          rating: toStars(rawAverage),
          rawAverage: Math.round(rawAverage * 1000) / 1000,
          votes: venue.voters,
          capturedAt: file.capturedAt,
        },
      };
    });
}

/** To add a source: its data file, with permission or an open licence, and how its scale becomes 1–5. */
const EXTERNAL_SOURCES: readonly (readonly ExternalVenue[])[] = [
  loadSource(bvegBarcelona, rescaleBvegAverage),
  loadSource(mangroveVegan, mangroveToStars),
];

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

function distanceMeters(latA: number, lonA: number, latB: number, lonB: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(latB - latA);
  const dLon = toRad(lonB - lonA);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(latA)) * Math.cos(toRad(latB)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Each source's rating of the venue, from its closest venue whose name matches (a similar name within
 * MATCH_RADIUS_METERS, or the same name within SAME_BRAND_RADIUS_METERS), merged into one weighted by votes.
 */
export function findExternalRating(venue: { name?: string; latitude?: number; longitude?: number }): ExternalRating | undefined {
  const { name, latitude, longitude } = venue;
  if (!name || typeof latitude !== "number" || typeof longitude !== "number") return undefined;
  const compactName = nameTokens(name).join(" ");

  const sources: ExternalRatingSource[] = [];
  for (const sourceVenues of EXTERNAL_SOURCES) {
    let best: { rating: ExternalRatingSource; distance: number } | undefined;
    for (const candidate of sourceVenues) {
      const distance = distanceMeters(latitude, longitude, candidate.latitude, candidate.longitude);
      const sameBrand =
        distance <= SAME_BRAND_RADIUS_METERS && compactName !== "" && compactName === nameTokens(candidate.name).join(" ");
      const nearbyMatch = distance <= MATCH_RADIUS_METERS && venueNamesMatch(name, candidate.name);
      if (!sameBrand && !nearbyMatch) continue;
      if (!best || distance < best.distance) best = { rating: candidate.rating, distance };
    }
    if (best) sources.push(best.rating);
  }
  return mergeExternalRatings(sources);
}

/** One rating from several sources: the mean of their ratings, weighted by each source's votes. */
export function mergeExternalRatings(sources: ExternalRatingSource[]): ExternalRating | undefined {
  const votes = sources.reduce((sum, source) => sum + source.votes, 0);
  if (sources.length === 0 || votes <= 0) return undefined;
  const rating = sources.reduce((sum, source) => sum + source.rating * source.votes, 0) / votes;
  return { rating: round2(rating), votes, sources };
}

/** How many own reviews an external rating is worth: its votes, up to EXTERNAL_RATING_PRIOR_WEIGHT. */
export function externalRatingWeight(external: Pick<ExternalRating, "votes"> | undefined): number {
  return external ? Math.min(EXTERNAL_RATING_PRIOR_WEIGHT, external.votes) : 0;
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

/** The venue with its external rating attached, and `rating` set from it. Unchanged when there is none. */
export function withExternalRating<
  T extends { name?: string; latitude?: number; longitude?: number; rating?: number; externalRating?: ExternalRating },
>(venue: T): T {
  const externalRating = findExternalRating(venue);
  if (!externalRating) return venue;
  return { ...venue, rating: externalRating.rating, externalRating };
}
