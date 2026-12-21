/**
 * @file curated-restaurants.ts
 * @description Curated collection of strictly 100% verified vegan restaurants in Catalonia and worldwide hubs.
 * Provides instant zero-latency map markers, saves external API quota, and guarantees 100% vegan compliance.
 */
import { FEATURED_RESTAURANTS, type RestaurantCandidate } from "@vegan-tools/domain";
export const CURATED_RESTAURANTS: RestaurantCandidate[] = FEATURED_RESTAURANTS;

function normalizeVenueName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function metersBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** How far a search result may be from a curated venue with the same name and still be that venue. */
const CURATED_MATCH_RADIUS_METERS = 300;

/**
 * A place inherits a curated venue's data (and its 100 % vegan status) only when it is the same
 * place: the same name, once accents and punctuation are ignored, and within a few hundred metres.
 * A loose substring match made "Bar" or "Park Café" inherit "Blu Bar" and "ARK".
 */
export function findCuratedVenue(
  name: string,
  coordinates?: { latitude: number; longitude: number },
): RestaurantCandidate | undefined {
  const normalized = normalizeVenueName(name);
  if (!normalized || !coordinates || !Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude)) {
    return undefined;
  }
  return CURATED_RESTAURANTS.find(
    (venue) =>
      normalizeVenueName(venue.name) === normalized &&
      metersBetween(venue, coordinates) <= CURATED_MATCH_RADIUS_METERS,
  );
}

/**
 * The diet a menu analysis may assume for a restaurant. A 100 % vegan or vegetarian context makes
 * the analyzer mark every dish as such and skips the dish review, and the result is cached for
 * everyone, so it comes only from the curated catalog, never from what a client sends.
 */
export function trustedRestaurantDiet(
  restaurant?: Pick<RestaurantCandidate, "id" | "name" | "latitude" | "longitude">,
): { isVegan?: boolean; isVegetarian?: boolean } {
  if (!restaurant) return {};
  const id = restaurant.id?.replace(/^featured-/, "");
  const curated =
    CURATED_RESTAURANTS.find((venue) => venue.id === id) ??
    findCuratedVenue(restaurant.name, { latitude: restaurant.latitude, longitude: restaurant.longitude });
  if (!curated) return {};
  return { isVegan: curated.isVegan || undefined, isVegetarian: curated.isVegetarian || undefined };
}
