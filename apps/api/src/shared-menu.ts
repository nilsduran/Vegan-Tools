/**
 * @file shared-menu.ts
 * @description The menu of a restaurant that everyone sees: the curated one or the one in the shared
 * cache, with the dishes people have corrected.
 */

import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import type { EditedPlace, EditSnapshot } from "./community-edits.js";
import { CURATED_MENUS } from "./curated-menus.js";
import { CURATED_RESTAURANTS, curatedVenueOf, trustedRestaurantDiet } from "./curated-restaurants.js";
import { curatedWebsiteDiet } from "./known-restaurants.js";
import { applyDishRules } from "./menu-verification.js";
import type { CachedRestaurantMenu, RestaurantMenuCache } from "./restaurant-menu-cache.js";

/** The label of a menu that the server found on a website by itself. */
export const WEBSITE_MENU_LABEL = "Restaurant website";

/** Whether the place is 100% vegan, so that "calamars" there are too. As when the menu was read (routes/menus.ts). */
function isVeganVenue({ restaurant, menu }: CachedRestaurantMenu, edits: EditSnapshot): boolean {
  // Someone may have said that it is not, and it cannot be known now.
  if (!edits.complete) return false;
  const asShown = (venue: RestaurantCandidate) => edits.place(venue).restaurant;
  // With an uploaded menu, the address is whatever the person wrote.
  const website = menu.sourceLabel === WEBSITE_MENU_LABEL ? menu.sourceUrl : undefined;
  return Boolean(trustedRestaurantDiet(restaurant, asShown).isVegan || (website && curatedWebsiteDiet(website, asShown).isVegan));
}

/**
 * A saved menu as everyone sees it: with today's rules, which may know words that they did not know when
 * it was read, and then people's corrections, which have the last word. Nothing when it was read believing
 * that the place was vegan, as the curated ones are, and someone has said since that it is not: every dish
 * would still say so.
 */
export function asShared(entry: CachedRestaurantMenu, edits: EditSnapshot): CachedRestaurantMenu | undefined {
  const venue = curatedVenueOf(entry.restaurant);
  const { loweredAt } = venue ? edits.place(venue) : {};
  if (loweredAt && Date.parse(loweredAt) > Date.parse(entry.savedAt)) return undefined;
  return {
    ...entry,
    restaurant: edits.place(entry.restaurant).restaurant,
    menu: edits.menu(entry.restaurant, isVeganVenue(entry, edits) ? entry.menu : applyDishRules(entry.menu)),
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
  const shared = entry && asShared(entry, edits);
  return shared && { place: entry.restaurant, menu: shared.menu, curated: false };
}
