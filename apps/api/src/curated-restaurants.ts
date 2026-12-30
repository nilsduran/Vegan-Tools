/**
 * @file curated-restaurants.ts
 * @description Curated collection of strictly 100% verified vegan restaurants in Catalonia and worldwide hubs.
 * Provides instant zero-latency map markers, saves external API quota, and guarantees 100% vegan compliance.
 */
import { CATALOGUE_RESTAURANTS, FEATURED_RESTAURANTS, type RestaurantCandidate } from "@vegan-tools/domain";
import { CONFIRMED_VEGAN_VENUES } from "./confirmed-vegan.js";
export const CURATED_RESTAURANTS: RestaurantCandidate[] = FEATURED_RESTAURANTS;
/** What search can answer with: the 100 % vegan catalogue and the places that are not. */
export const SEARCHABLE_RESTAURANTS: RestaurantCandidate[] = [...CURATED_RESTAURANTS, ...CATALOGUE_RESTAURANTS];

export function normalizeVenueName(name: string): string {
  return name
    .normalize("NFD")
    // Not every diacritic: in Japanese, "が" and "か" are different letters, and in Thai or Hindi
    // the vowels are marks. The last range only says how to draw an emoji.
    .replace(/[\u0300-\u036f·\ufe00-\ufe0f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

export function metersBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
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

/** "Barcelona" in "Carrer d'Aribau, 65, 08011 Barcelona": some records add it to the name ("Mad Mad Vegan - Barcelona"). */
const cityOf = ({ address }: RestaurantCandidate) => address.split(",").at(-1)!.replace(/\d+/g, "").trim();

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
  const place = { name, ...coordinates };
  return CURATED_RESTAURANTS.find((venue) =>
    isSamePlace(venue, place) || isSamePlace({ ...venue, name: `${venue.name} ${cityOf(venue)}` }, place));
}

/** A place that is not in the catalog, but says itself that it is 100% vegan. */
export function confirmedVenueOf(
  restaurant: Pick<RestaurantCandidate, "id" | "name" | "latitude" | "longitude">,
): RestaurantCandidate | undefined {
  if (!CONFIRMED_VEGAN_VENUES.some((venue) => isSamePlace(venue, restaurant))) return undefined;
  return { address: "", mapUrl: "", provider: "openstreetmap", ...restaurant, isVegan: true, isVegetarian: true };
}

/** The curated venue that a record is, whatever provider it comes from. */
export function curatedVenueOf(
  restaurant: Pick<RestaurantCandidate, "id" | "name" | "latitude" | "longitude">,
): RestaurantCandidate | undefined {
  const withoutPrefix = (id: string | undefined) => id?.replace(/^featured-/, "");
  const id = withoutPrefix(restaurant.id);
  return CURATED_RESTAURANTS.find((venue) => withoutPrefix(venue.id) === id) ?? findCuratedVenue(restaurant.name, restaurant);
}

/**
 * The diet a menu analysis may assume for a restaurant. A 100 % vegan or vegetarian context makes
 * the analyzer mark every dish as such and skips the dish review, and the result is cached for
 * everyone, so it comes only from the curated catalog and the places confirmed one by one, never from
 * what a client sends. `asShown` applies people's corrections: they can say that a place is no longer vegan.
 */
export function trustedRestaurantDiet(
  restaurant: Pick<RestaurantCandidate, "id" | "name" | "latitude" | "longitude"> | undefined,
  asShown: (venue: RestaurantCandidate) => RestaurantCandidate = (venue) => venue,
): { isVegan?: boolean; isVegetarian?: boolean } {
  const curated = restaurant && (curatedVenueOf(restaurant) ?? confirmedVenueOf(restaurant));
  if (!curated) return {};
  const { isVegan, isVegetarian } = asShown(curated);
  return { isVegan: isVegan || undefined, isVegetarian: isVegetarian || undefined };
}
