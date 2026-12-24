/**
 * @file shared-menu.ts
 * @description The menu of a restaurant that everyone sees: the curated one or the one in the shared
 * cache, with the dishes people have corrected.
 */

import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import type { EditedPlace, EditSnapshot } from "./community-edits.js";
import { CURATED_MENUS } from "./curated-menus.js";
import { CURATED_RESTAURANTS, trustedRestaurantDiet } from "./curated-restaurants.js";
import type { CachedRestaurantMenu, RestaurantMenuCache } from "./restaurant-menu-cache.js";

/**
 * A cached menu as everyone sees it. Nothing when it was read believing that the place was vegan or
 * vegetarian and someone has said since that it is not: every dish would still be marked as such.
 */
export function asShared(entry: CachedRestaurantMenu, edits: EditSnapshot): CachedRestaurantMenu | undefined {
  const { restaurant, loweredAt } = edits.place(entry.restaurant);
  const assumed = trustedRestaurantDiet(entry.restaurant);
  if (loweredAt && Date.parse(loweredAt) > Date.parse(entry.savedAt) && (assumed.isVegan || assumed.isVegetarian)) {
    return undefined;
  }
  return { ...entry, restaurant, menu: edits.menu(entry.restaurant, entry.menu) };
}

/** `known`, when given, also finds the menu saved for the same place with another provider's id. Throws when the cache cannot be read. */
export async function findSharedMenu(
  id: string,
  cache: RestaurantMenuCache | undefined,
  edits: EditSnapshot,
  known?: RestaurantCandidate,
): Promise<{ place: EditedPlace; menu: MenuDraft; curated: boolean } | undefined> {
  const cleanId = id.replace(/^(?:featured-|curated-)/, "");
  const unknownPlace: RestaurantCandidate = {
    id: cleanId,
    name: "",
    address: "",
    latitude: 0,
    longitude: 0,
    mapUrl: "",
    provider: "curated",
  };

  const curated = CURATED_MENUS[cleanId] || CURATED_MENUS[id];
  if (curated) {
    const place = CURATED_RESTAURANTS.find((venue) => venue.id === id || venue.id === cleanId) ?? unknownPlace;
    return { place, menu: edits.menu(place, curated), curated: true };
  }

  const entry =
    (await cache?.get(unknownPlace)) ??
    (known || id !== cleanId ? await cache?.get(known ?? { ...unknownPlace, id }) : undefined);
  const shared = entry && asShared(entry, edits);
  return shared && { place: entry.restaurant, menu: shared.menu, curated: false };
}
