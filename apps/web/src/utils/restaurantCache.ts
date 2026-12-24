/**
 * @file restaurantCache.ts
 * @description Lightweight client-side cache for dynamically discovered restaurant candidates.
 * Stores venue details (name, address, coordinates, hours, cuisine, image) in localStorage,
 * allowing any restaurant across the city to be pinned in Top 4 and viewed on /restaurant/:id
 * with zero network delay and negligible memory footprint (<50 KB).
 */

import type { RestaurantCandidate } from "@vegan-tools/domain";

const RESTAURANT_CACHE_KEY = "vegan-tools-restaurant-cache";
const MAX_CACHED_ITEMS = 100;

/** The map link of a favourite that is only known from the diary. No provider returns it. */
export const UNKNOWN_PLACE_MAP_URL = "https://www.openstreetmap.org";

export function getCachedRestaurantsMap(): Record<string, RestaurantCandidate> {
  if (typeof window === "undefined" || !window.localStorage) return {};
  try {
    const raw = localStorage.getItem(RESTAURANT_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, RestaurantCandidate>;
    if (typeof parsed !== "object" || parsed === null) return {};
    // Until December 2026 these were saved, here and in the account, as vegan without any proof.
    for (const place of Object.values(parsed)) {
      if (place?.mapUrl === UNKNOWN_PLACE_MAP_URL) delete place.isVegan;
    }
    return parsed;
  } catch {
    return {};
  }
}

export function getCachedRestaurant(id: string): RestaurantCandidate | undefined {
  if (!id) return undefined;
  const map = getCachedRestaurantsMap();
  return map[id];
}

export function saveCachedRestaurant(restaurant: RestaurantCandidate): void {
  if (!restaurant?.id || typeof window === "undefined" || !window.localStorage) return;
  try {
    const map = getCachedRestaurantsMap();
    map[restaurant.id] = restaurant;

    // Prune oldest entries if exceeding MAX_CACHED_ITEMS
    const keys = Object.keys(map);
    if (keys.length > MAX_CACHED_ITEMS) {
      const keysToDelete = keys.slice(0, keys.length - MAX_CACHED_ITEMS);
      for (const k of keysToDelete) {
        delete map[k];
      }
    }

    localStorage.setItem(RESTAURANT_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota limits silently
  }
}

export function saveCachedRestaurants(restaurants: RestaurantCandidate[]): void {
  if (!Array.isArray(restaurants) || restaurants.length === 0) return;
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const map = getCachedRestaurantsMap();
    for (const r of restaurants) {
      if (r?.id) {
        map[r.id] = r;
      }
    }

    const keys = Object.keys(map);
    if (keys.length > MAX_CACHED_ITEMS) {
      const keysToDelete = keys.slice(0, keys.length - MAX_CACHED_ITEMS);
      for (const k of keysToDelete) {
        delete map[k];
      }
    }

    localStorage.setItem(RESTAURANT_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota limits silently
  }
}

const CUSTOM_RESTAURANTS_KEY = "vegan-tools-custom-restaurants";

/** Restaurants added on this device before they were shared with everyone. Nothing writes them any more. */
export function getCustomRestaurants(): RestaurantCandidate[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(CUSTOM_RESTAURANTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...item,
      isFeatured: false,
    })) as RestaurantCandidate[];
  } catch {
    return [];
  }
}
