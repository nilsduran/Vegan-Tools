import { CATALOGUE_RESTAURANTS, FEATURED_RESTAURANTS, type RestaurantCandidate } from "@vegan-tools/domain";
import { getCachedRestaurant } from "./restaurantCache";

/** What this device knows of a place, without asking the API. */
export function findKnownPlace(id: string): RestaurantCandidate | undefined {
  return getCachedRestaurant(id) ?? [...FEATURED_RESTAURANTS, ...CATALOGUE_RESTAURANTS].find((place) => place.id === id);
}
