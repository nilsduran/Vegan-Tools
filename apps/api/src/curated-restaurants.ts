/**
 * @file curated-restaurants.ts
 * @description Curated collection of strictly 100% verified vegan restaurants in Catalonia and worldwide hubs.
 * Provides instant zero-latency map markers, saves external API quota, and guarantees 100% vegan compliance.
 */
import { FEATURED_RESTAURANTS, type RestaurantCandidate } from "@vegan-tools/domain";
export const CURATED_RESTAURANTS: RestaurantCandidate[] = FEATURED_RESTAURANTS;

export function normalizeVenueName(name: string): string {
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

/** How far apart two records with the same name may be and still be the same venue. */
export const SAME_PLACE_RADIUS_METERS = 300;

type Place = Pick<RestaurantCandidate, "name" | "latitude" | "longitude">;

/** Whether two records, maybe from different providers and with different ids, are one venue. */
export function isSamePlace(a: Place, b: Place): boolean {
  const name = normalizeVenueName(a.name);
  return name !== "" && name === normalizeVenueName(b.name) && metersBetween(a, b) <= SAME_PLACE_RADIUS_METERS;
}

/**
 * A place inherits a curated venue's data (and its 100 % vegan status) only when it is the same
 * place: the same name, once accents and punctuation are ignored, and within a few hundred metres.
 * A loose substring match made "Bar" or "Park Café" inherit "Blu Bar" and "ARK".
 */
export function findCuratedVenue(
  name: string,
  coordinates?: { latitude: number; longitude: number },
): RestaurantCandidate | undefined {
  if (!coordinates || !Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude)) {
    return undefined;
  }
  return CURATED_RESTAURANTS.find((venue) => isSamePlace(venue, { name, ...coordinates }));
}

/**
 * The diet a menu analysis may assume for a restaurant. A 100 % vegan or vegetarian context makes
 * the analyzer mark every dish as such and skips the dish review, and the result is cached for
 * everyone, so it comes only from the curated catalog, never from what a client sends. `asShown`
 * applies people's corrections: they can say that a curated place is no longer vegan.
 */
export function trustedRestaurantDiet(
  restaurant: Pick<RestaurantCandidate, "id" | "name" | "latitude" | "longitude"> | undefined,
  asShown: (venue: RestaurantCandidate) => RestaurantCandidate = (venue) => venue,
): { isVegan?: boolean; isVegetarian?: boolean } {
  if (!restaurant) return {};
  const id = restaurant.id?.replace(/^featured-/, "");
  const curated =
    CURATED_RESTAURANTS.find((venue) => venue.id === id) ??
    findCuratedVenue(restaurant.name, { latitude: restaurant.latitude, longitude: restaurant.longitude });
  if (!curated) return {};
  const { isVegan, isVegetarian } = asShown(curated);
  return { isVegan: isVegan || undefined, isVegetarian: isVegetarian || undefined };
}
