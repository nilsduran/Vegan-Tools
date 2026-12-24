import type { RestaurantCandidate } from "./schemas.js";

/** How vegan a place is, as far as the data says. `undefined` means it says nothing. */
export type RestaurantDiet = "all_vegan" | "vegetarian" | "vegan_options";

const VEGAN_NAME_HINTS = ["vegan", "vegà", "vegano", "vegana", "plant-based", "plant based", "100% vegetal"];
const VEGETARIAN_NAME_HINTS = ["vegetarian", "vegetarià", "vegetariano"];

/**
 * One reading for the list label, the detail badge and the pin colour, so the three never
 * disagree. OpenStreetMap `diet:*=yes` means the place has options, not that it is vegan or
 * vegetarian: only `=only` (or the API's own `isVegan` / `isVegetarian`) does.
 *
 * A name with "vegan" in it never makes a place all vegan: it may serve anything else too. At most
 * it hints at vegan options, and only when nothing says that the place is vegetarian.
 *
 * An explicit `false` comes from people's corrections and wins over the name and the tags.
 */
export function getRestaurantDiet(restaurant: RestaurantCandidate): RestaurantDiet | undefined {
  const tags = (restaurant.tags ?? []).map((t) => t.toLowerCase());
  const cuisine = (restaurant.cuisine ?? "").toLowerCase();
  const name = (restaurant.name ?? "").toLowerCase();

  if (
    restaurant.isVegan ||
    (restaurant.isVegan !== false &&
      (tags.includes("vegan") ||
        tags.includes("diet:vegan=only") ||
        cuisine === "vegan"))
  ) {
    return "all_vegan";
  }

  if (
    restaurant.isVegetarian ||
    (restaurant.isVegetarian !== false &&
      (tags.includes("vegetarian") ||
        tags.includes("diet:vegetarian=only") ||
        cuisine === "vegetarian" ||
        VEGETARIAN_NAME_HINTS.some((hint) => name.includes(hint))))
  ) {
    return "vegetarian";
  }

  if (
    tags.some((t) => t.includes("vegan")) ||
    (restaurant.isVegan !== false && VEGAN_NAME_HINTS.some((hint) => name.includes(hint)))
  ) {
    return "vegan_options";
  }
  return undefined;
}
