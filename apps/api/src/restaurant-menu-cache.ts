import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { databaseFetch } from "./database-fetch.js";
import { supabaseCredentialsFromEnvironment } from "./environment.js";
import { CURATED_MENUS } from "./curated-menus.js";
import { findCuratedVenue, isSamePlace, SAME_PLACE_RADIUS_METERS } from "./curated-restaurants.js";

/**
 * `listedAsVegan` is what the server itself knew when the menu was saved. The rest of the record, `isVegan`
 * too, may be what a browser sent; these fields are not in the schema of a request, so they never come from one.
 * `brandKey` is there when the menu was read from the website the server knows for the place (brand-menu.ts).
 */
export type SavedRestaurant = RestaurantCandidate & { listedAsVegan?: boolean; brandKey?: string };

export interface CachedRestaurantMenu {
  restaurant: SavedRestaurant;
  menu: MenuDraft;
  savedAt: string;
}

export interface RestaurantMenuCache {
  get(restaurant: RestaurantCandidate): Promise<CachedRestaurantMenu | undefined>;
  /** The last menu read for any place of a brand. */
  getBrand(brandKey: string): Promise<CachedRestaurantMenu | undefined>;
  list(limit?: number): Promise<CachedRestaurantMenu[]>;
  save(restaurant: SavedRestaurant, menu: MenuDraft): Promise<void>;
}

function restaurantKey(restaurant: RestaurantCandidate) {
  if (restaurant.id && restaurant.id !== "manual") {
    return restaurant.id.toLowerCase();
  }
  return `manual:${restaurant.name.trim().toLocaleLowerCase()}:${
    restaurant.address.trim().toLocaleLowerCase()
  }`;
}

/** Menus re-saved from an upload carry 0, 0: that is "unknown", not a place. */
function hasPosition({ latitude, longitude }: RestaurantCandidate): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && (latitude !== 0 || longitude !== 0);
}

function isServable({ menu }: CachedRestaurantMenu): boolean {
  return menu.status === "ready" && menu.sections.length > 0;
}

/**
 * "Has vegan options" was read as "100 % vegan", and the analyser then marked every dish as vegan. The
 * analyser was fixed on 2026-12-21 and the label of Geoapify places on 2026-12-22 at 07:55 UTC. Menus
 * saved before that are not served; the next visit analyses them again.
 */
const DIET_FIX_DEPLOYED = Date.parse("2026-12-22T12:00:00Z");
function isTrustedDiet({ restaurant, savedAt }: CachedRestaurantMenu): boolean {
  if (!restaurant.isVegan && !restaurant.isVegetarian) return true;
  return Date.parse(savedAt) >= DIET_FIX_DEPLOYED || Boolean(findCuratedVenue(restaurant.name, restaurant));
}

function cachedMenu(menu: MenuDraft): MenuDraft {
  return { ...menu, editToken: "cached" };
}

export class MemoryRestaurantMenuCache implements RestaurantMenuCache {
  private readonly menus = new Map<string, CachedRestaurantMenu>();

  async get(restaurant: RestaurantCandidate) {
    const key = restaurantKey(restaurant);
    const direct = this.menus.get(key);
    if (direct) return direct;

    const curated = CURATED_MENUS[restaurant.id] || CURATED_MENUS[key];
    if (curated) {
      return {
        restaurant,
        menu: cachedMenu(curated),
        savedAt: curated.createdAt,
      };
    }

    if (!hasPosition(restaurant)) return undefined;
    return [...this.menus.values()].find(
      (entry) => isServable(entry) && hasPosition(entry.restaurant) && isSamePlace(entry.restaurant, restaurant),
    );
  }

  async getBrand(brandKey: string) {
    return [...this.menus.values()].reverse().find((entry) => isServable(entry) && entry.restaurant.brandKey === brandKey);
  }

  async list(limit = 12) {
    return [...this.menus.values()]
      .sort((left, right) => right.savedAt.localeCompare(left.savedAt))
      .slice(0, limit);
  }

  async save(restaurant: SavedRestaurant, menu: MenuDraft) {
    this.menus.set(restaurantKey(restaurant), {
      restaurant,
      menu: cachedMenu(menu),
      savedAt: new Date().toISOString(),
    });
  }
}

/**
 * Menus analysed before this date never had the second look at their vegan dishes
 * (menu-verification.ts), so they are read again instead of served from the cache.
 */
const VERIFIED_SINCE = "2026-11-23T00:00:00Z";

export class SupabaseRestaurantMenuCache implements RestaurantMenuCache {
  constructor(
    private readonly url: string,
    private readonly secretKey: string,
  ) {}

  private headers(extra: Record<string, string> = {}) {
    return {
      apikey: this.secretKey,
      Authorization: `Bearer ${this.secretKey}`,
      "Content-Type": "application/json",
      ...extra,
    };
  }

  private async read(filters: Array<[string, string]>, limit: number): Promise<CachedRestaurantMenu[]> {
    const endpoint = new URL("/rest/v1/restaurant_menu_cache", this.url);
    endpoint.search = new URLSearchParams([
      ["select", "restaurant,menu,updated_at"],
      ...filters,
      ["order", "updated_at.desc"],
      ["limit", String(limit)],
    ]).toString();
    const response = await fetch(endpoint, { headers: this.headers(), signal: AbortSignal.timeout(5_000) });
    if (!response.ok) {
      throw new Error(`Shared menu cache read failed (${response.status}).`);
    }
    const rows = await response.json() as Array<{
      restaurant: SavedRestaurant;
      menu: MenuDraft;
      updated_at: string;
    }>;
    return rows
      .map((row) => ({ restaurant: row.restaurant, menu: cachedMenu(row.menu), savedAt: row.updated_at }))
      .filter(isTrustedDiet);
  }

  async get(restaurant: RestaurantCandidate) {
    const [exact] = await this.read([
      ["restaurant_key", `eq.${restaurantKey(restaurant)}`],
      ["updated_at", `gte.${VERIFIED_SINCE}`],
    ], 1);
    if (exact || !hasPosition(restaurant)) return exact;

    // The same venue has another id in each provider: look for it by position and name.
    const { latitude, longitude } = restaurant;
    const latitudeMargin = SAME_PLACE_RADIUS_METERS / 111_000;
    const longitudeMargin = latitudeMargin / Math.max(Math.cos((latitude * Math.PI) / 180), 0.01);
    const nearby = await this.read([
      ["updated_at", `gte.${VERIFIED_SINCE}`],
      ["restaurant->latitude", `gte.${latitude - latitudeMargin}`],
      ["restaurant->latitude", `lte.${latitude + latitudeMargin}`],
      ["restaurant->longitude", `gte.${longitude - longitudeMargin}`],
      ["restaurant->longitude", `lte.${longitude + longitudeMargin}`],
    ], 100);
    return nearby.find((entry) => isServable(entry) && isSamePlace(entry.restaurant, restaurant));
  }

  async getBrand(brandKey: string) {
    const entries = await this.read([
      ["restaurant->>brandKey", `eq.${brandKey}`],
      ["updated_at", `gte.${VERIFIED_SINCE}`],
    ], 5);
    return entries.find(isServable);
  }

  async list(limit = 12) {
    return this.read([], limit);
  }

  async save(restaurant: SavedRestaurant, menu: MenuDraft) {
    const endpoint = new URL("/rest/v1/restaurant_menu_cache", this.url);
    endpoint.searchParams.set("on_conflict", "restaurant_key");
    const response = await databaseFetch(endpoint, {
      method: "POST",
      headers: this.headers({
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify({
        restaurant_key: restaurantKey(restaurant),
        restaurant,
        menu: cachedMenu(menu),
        updated_at: new Date().toISOString(),
      }),
    });
    if (!response.ok) {
      throw new Error(`Shared menu cache write failed (${response.status}).`);
    }
  }
}

export function createRestaurantMenuCacheFromEnvironment(): RestaurantMenuCache {
  const credentials = supabaseCredentialsFromEnvironment();
  return credentials
    ? new SupabaseRestaurantMenuCache(credentials.url, credentials.secretKey)
    : new MemoryRestaurantMenuCache();
}
