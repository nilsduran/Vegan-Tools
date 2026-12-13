/**
 * @file external-rating-sources.ts
 * @description The external sources' data and matching a venue against it. Server-side only (the API, and the
 * script that writes data/external-ratings/curated.json): the data files are large, so the package index does not
 * export this module and the web app does not bundle it.
 */

import type { ExternalRating, ExternalRatingSource } from "./schemas.js";
import { mangroveToStars, mergeExternalRatings, nameTokens, rescaleBvegAverage, venueNamesMatch } from "./external-ratings.js";
import bvegBarcelona from "./data/external-ratings/bveg-barcelona.json" with { type: "json" };
import mangroveVegan from "./data/external-ratings/mangrove-vegan.json" with { type: "json" };
import spinachFullyVegan from "./data/external-ratings/spinach-fully-vegan.json" with { type: "json" };
import plantspackFullyVegan from "./data/external-ratings/plantspack-fully-vegan.json" with { type: "json" };

/** Maximum distance between our venue and the source's venue for a match on a similar name. */
const MATCH_RADIUS_METERS = 150;

/**
 * Another branch of the same venue (Vrutal and Desoriente have one in the Eixample and one in Poblenou):
 * an identical name within the same city counts too.
 */
const SAME_BRAND_RADIUS_METERS = 10_000;

/** A venue as a source file lists it: either a score, or the sum of its votes and how many there are. */
type SourceVenue = { name: string; latitude: number; longitude: number; sourceUrl?: string } & (
  | { points: number; voters: number }
  | { score: number }
);

interface SourceFile {
  source: string;
  sourceName: string;
  sourceUrl: string;
  capturedAt: string;
  licenseUrl?: string;
  venues: SourceVenue[];
}

interface ExternalVenue {
  name: string;
  latitude: number;
  longitude: number;
  rating: ExternalRatingSource;
}

function loadSource(file: SourceFile, toStars: (rawAverage: number) => number): ExternalVenue[] {
  return file.venues.flatMap((venue) => {
    const counted = "voters" in venue;
    if (counted && venue.voters <= 0) return [];
    const rawAverage = counted ? venue.points / venue.voters : venue.score;
    return [
      {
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
          ...(counted ? { votes: venue.voters } : {}),
          capturedAt: file.capturedAt,
        },
      },
    ];
  });
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Spinach publishes its own 1–5 score, already penalised when it rests on few reviews; PlantsPack, the plain 1–5 average of its reviews. */
const asIs = (rawAverage: number) => round2(rawAverage);

/** To add a source: its data file, with permission or an open licence, and how its scale becomes 1–5. */
const EXTERNAL_SOURCES: readonly (readonly ExternalVenue[])[] = [
  loadSource(bvegBarcelona as SourceFile, rescaleBvegAverage),
  loadSource(mangroveVegan as SourceFile, mangroveToStars),
  loadSource(spinachFullyVegan as SourceFile, asIs),
  loadSource(plantspackFullyVegan as SourceFile, asIs),
];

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

/** The venue with its external rating attached, and `rating` set from it. Unchanged when there is none. */
export function withExternalRating<
  T extends { name?: string; latitude?: number; longitude?: number; rating?: number; externalRating?: ExternalRating },
>(venue: T): T {
  const externalRating = findExternalRating(venue);
  if (!externalRating) return venue;
  return { ...venue, rating: externalRating.rating, externalRating };
}
