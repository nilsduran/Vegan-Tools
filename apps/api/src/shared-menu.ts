/**
 * @file shared-menu.ts
 * @description The menu of a restaurant that everyone sees: the curated one or the one in the shared
 * cache, with the dishes people have corrected.
 */

import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { brandMenuKey } from "./brand-menu.js";
import type { EditedPlace, EditSnapshot } from "./community-edits.js";
import { CURATED_MENUS } from "./curated-menus.js";
import { CURATED_RESTAURANTS, confirmedVenueOf, curatedVenueOf, trustedRestaurantDiet } from "./curated-restaurants.js";
import { applyDishRules, doubtAnimalDishes, doubtVagueDishes } from "./menu-verification.js";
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
  const isListed = isListedAsVegan(entry.restaurant, entry.restaurant.listedAsVegan || known?.isVegan, edits);
  return { ...menu, sections: isListed ? doubtAnimalDishes(menu.sections) : doubtVagueDishes(menu.sections) };
}

/**
 * A saved menu as everyone sees it: with today's rules, which may know words that they did not know when
 * it was read, and then people's corrections, which have the last word. Nothing when it was read believing
 * that the place was vegan, as the curated ones are, and someone has said since that it is not: every dish
 * would still say so. `known` is the server's own record of the place, when it has one.
 */
export function asShared(entry: CachedRestaurantMenu, edits: EditSnapshot, known?: RestaurantCandidate): CachedRestaurantMenu | undefined {
  const venue = curatedVenueOf(entry.restaurant) ?? confirmedVenueOf(entry.restaurant);
  const { loweredAt } = venue ? edits.place(venue) : {};
  if (loweredAt && Date.parse(loweredAt) > Date.parse(entry.savedAt)) return undefined;
  return {
    ...entry,
    restaurant: edits.place(entry.restaurant).restaurant,
    menu: edits.menu(entry.restaurant, withTodaysRules(entry, edits, known)),
  };
}

/**
 * The menu read for another place of the same brand, for a place without one of its own. The rules are those
 * of this place. The corrections are first those of the place where it was read, because its dishes are the
 * brand's, and then this one's. Throws when the cache cannot be read.
 */
export async function findBrandMenu(
  place: RestaurantCandidate,
  cache: RestaurantMenuCache | undefined,
  edits: EditSnapshot,
  known?: RestaurantCandidate,
): Promise<{ place: EditedPlace; menu: MenuDraft } | undefined> {
  const diet = edits.complete ? trustedRestaurantDiet(place, (venue) => edits.place(venue).restaurant) : {};
  const key = brandMenuKey(place, diet);
  const entry = key ? await cache?.getBrand(key) : undefined;
  if (!entry || !asShared(entry, edits)) return undefined;
  const menu = withTodaysRules({ ...entry, restaurant: place }, edits, known);
  return {
    place: entry.restaurant,
    menu: { ...edits.menu(place, edits.menu(entry.restaurant, menu)), restaurantName: place.name, brandMenu: true },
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
  if (!entry) {
    const brand = known && (await findBrandMenu(edits.place(known).restaurant, cache, edits, known));
    return brand && { ...brand, curated: false };
  }
  const shared = asShared(entry, edits, known);
  return shared && { place: entry.restaurant, menu: shared.menu, curated: false };
}
