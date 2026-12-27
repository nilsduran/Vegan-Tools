/**
 * @file shared-menu.ts
 * @description The menu of a restaurant that everyone sees: the curated one or the one in the shared
 * cache, with the dishes people have corrected.
 */

import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import type { EditedPlace, EditSnapshot } from "./community-edits.js";
import { CURATED_MENUS } from "./curated-menus.js";
import { CURATED_RESTAURANTS, curatedVenueOf, trustedRestaurantDiet } from "./curated-restaurants.js";
import { applyDishRules, doubtAnimalDishes } from "./menu-verification.js";
import type { CachedRestaurantMenu, RestaurantMenuCache } from "./restaurant-menu-cache.js";

/** Whether the place is 100% vegan, so that "calamars" there are too. As when the menu was read (routes/menus.ts). */
function isVeganVenue({ restaurant }: CachedRestaurantMenu, edits: EditSnapshot): boolean {
  // Someone may have said that it is not, and it cannot be known now.
  if (!edits.complete) return false;
  return Boolean(trustedRestaurantDiet(restaurant, (venue) => edits.place(venue).restaurant).isVegan);
}

/**
 * Whether a place counts as 100% vegan without being curated: the map says so (`listed`), or someone with
 * an account, and nobody has said since that it is not. Never because a browser says it.
 */
export function isListedAsVegan(place: RestaurantCandidate, listed: boolean | undefined, edits: EditSnapshot): boolean {
  return edits.complete && Boolean(edits.place({ ...place, isVegan: listed }).restaurant.isVegan);
}

function withTodaysRules(entry: CachedRestaurantMenu, edits: EditSnapshot, known?: RestaurantCandidate): MenuDraft {
  if (isVeganVenue(entry, edits)) return entry.menu;
  const menu = applyDishRules(entry.menu);
  return isListedAsVegan(entry.restaurant, entry.restaurant.listedAsVegan || known?.isVegan, edits)
    ? { ...menu, sections: doubtAnimalDishes(menu.sections) }
    : menu;
}

/**
 * A saved menu as everyone sees it: with today's rules, which may know words that they did not know when
 * it was read, and then people's corrections, which have the last word. Nothing when it was read believing
 * that the place was vegan, as the curated ones are, and someone has said since that it is not: every dish
 * would still say so. `known` is the server's own record of the place, when it has one.
 */
export function asShared(entry: CachedRestaurantMenu, edits: EditSnapshot, known?: RestaurantCandidate): CachedRestaurantMenu | undefined {
  const venue = curatedVenueOf(entry.restaurant);
  const { loweredAt } = venue ? edits.place(venue) : {};
  if (loweredAt && Date.parse(loweredAt) > Date.parse(entry.savedAt)) return undefined;
  return {
    ...entry,
    restaurant: edits.place(entry.restaurant).restaurant,
    menu: edits.menu(entry.restaurant, withTodaysRules(entry, edits, known)),
  };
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
    const shared = asShared({ restaurant: place, menu: curated, savedAt: curated.createdAt }, edits);
    return shared && { place, menu: shared.menu, curated: true };
  }

  const entry =
    (await cache?.get(unknownPlace)) ??
    (known || id !== cleanId ? await cache?.get(known ?? { ...unknownPlace, id }) : undefined);
  const shared = entry && asShared(entry, edits, known);
  return shared && { place: entry.restaurant, menu: shared.menu, curated: false };
}
