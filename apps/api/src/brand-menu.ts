/**
 * @file brand-menu.ts
 * @description Which places share one menu: those with the same name whose website is the same page. A
 * place of a brand that has a page of its own there ("/restaurants/born") has its own menu.
 */

import type { RestaurantCandidate } from "@vegan-tools/domain";
import { normalizeVenueName } from "./curated-restaurants.js";

/** The page without what does not change it: "www.", the last "/", the language and where the visit comes from. */
function samePage(websiteUrl: string): string | undefined {
  try {
    const url = new URL(/^https?:\/\//i.test(websiteUrl.trim()) ? websiteUrl.trim() : `https://${websiteUrl.trim()}`);
    for (const name of [...url.searchParams.keys()]) if (/^(?:utm_|gclid|fbclid)/i.test(name)) url.searchParams.delete(name);
    const path = url.pathname.replace(/\/+$/, "").replace(/^\/[a-z]{2}$/i, "");
    return `${url.hostname.toLowerCase().replace(/^www\./, "")}${path}${url.search}`;
  } catch {
    return undefined;
  }
}

/**
 * `diet` is what the menu was read believing about the place: a menu read as the one of a 100% vegan
 * place says that every dish is vegan, and only another place like that may have it.
 */
export function brandMenuKey(
  { name, websiteUrl }: Pick<RestaurantCandidate, "name" | "websiteUrl">,
  diet: { isVegan?: boolean; isVegetarian?: boolean } = {},
): string | undefined {
  const page = websiteUrl && samePage(websiteUrl);
  const brand = normalizeVenueName(name);
  if (!page || !brand) return undefined;
  return [brand, page, diet.isVegan ? "vegan" : diet.isVegetarian ? "vegetarian" : ""].join("|");
}
