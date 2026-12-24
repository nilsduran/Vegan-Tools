/**
 * @file venue-store.ts
 * @description Reads the curated venues and the places closed for good (tombstones). What people correct
 * is in community-edits.ts.
 */

import type { RestaurantCandidate } from "@vegan-tools/domain";
import { isPermanentlyClosedVenue } from "@vegan-tools/domain";
import { FEATURED_RESTAURANTS } from "@vegan-tools/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "./supabase.js";

export type VenueLifecycleStatus =
  | "proposed"
  | "verified_active"
  | "under_review"
  | "temporarily_closed"
  | "permanently_closed";

export interface VenueRecord extends RestaurantCandidate {
  status: VenueLifecycleStatus;
  closedAt?: string;
  closureReason?: string;
  version: number;
  cityHub?: string;
}

export interface VenueSearchOptions {
  query?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  cityHub?: string;
  includeUnderReview?: boolean;
}

export interface VenueStore {
  getVenue(id: string): Promise<VenueRecord | undefined>;
  searchVenues(options: VenueSearchOptions): Promise<VenueRecord[]>;
  getCuratedVenues(hub?: string): Promise<VenueRecord[]>;
  isTombstone(id: string, name?: string): Promise<boolean>;
}

export class MemoryVenueStore implements VenueStore {
  private venues = new Map<string, VenueRecord>();
  private tombstones = new Set<string>();

  constructor() {
    this.seed();
  }

  private seed() {
    for (const r of FEATURED_RESTAURANTS) {
      if (isPermanentlyClosedVenue(r)) {
        this.tombstones.add(r.id);
        if (r.name) this.tombstones.add(r.name.trim().toLowerCase());
        continue;
      }
      this.venues.set(r.id, {
        ...r,
        status: "verified_active",
        version: 1,
      });
    }
  }

  async getVenue(id: string): Promise<VenueRecord | undefined> {
    const venue = this.venues.get(id);
    if (!venue || venue.status === "permanently_closed") return undefined;
    return venue;
  }

  async isTombstone(id: string, name?: string): Promise<boolean> {
    if (this.tombstones.has(id)) return true;
    if (name && this.tombstones.has(name.trim().toLowerCase())) return true;
    const v = this.venues.get(id);
    if (v && v.status === "permanently_closed") return true;
    return isPermanentlyClosedVenue({ id, name });
  }

  async searchVenues(options: VenueSearchOptions): Promise<VenueRecord[]> {
    const query = options.query?.trim().toLowerCase();
    const results: VenueRecord[] = [];

    for (const venue of this.venues.values()) {
      if (venue.status === "permanently_closed") continue;
      if (!options.includeUnderReview && venue.status === "under_review") continue;

      if (query && query.length > 0) {
        const matchesName = venue.name.toLowerCase().includes(query);
        const matchesAddress = (venue.address || "").toLowerCase().includes(query);
        const matchesCuisine = (venue.cuisine || "").toLowerCase().includes(query);
        const matchesTags = (venue.tags || []).some((t) => t.toLowerCase().includes(query));
        if (!matchesName && !matchesAddress && !matchesCuisine && !matchesTags) {
          continue;
        }
      }

      if (options.cityHub && venue.cityHub && venue.cityHub !== options.cityHub) {
        continue;
      }

      results.push(venue);
    }

    return results;
  }

  async getCuratedVenues(hub?: string): Promise<VenueRecord[]> {
    return Array.from(this.venues.values()).filter(
      (v) => v.isFeatured && v.isVegan && v.status === "verified_active" && (!hub || v.cityHub === hub),
    );
  }
}

/** Only 100 % vegan places can be featured, whatever the stored row says. */
function isFeaturedRow(row: { is_featured?: boolean; classification?: string }): boolean {
  return row.is_featured === true && row.classification === "100_percent_vegan";
}

export class SupabaseVenueStore implements VenueStore {
  constructor(
    private readonly client: SupabaseClient,
    private readonly fallback: VenueStore = new MemoryVenueStore(),
  ) {}

  async getVenue(id: string): Promise<VenueRecord | undefined> {
    try {
      const { data, error } = await this.client
        .from("venues")
        .select("*")
        .eq("id", id)
        .neq("status", "permanently_closed")
        .maybeSingle();

      if (error || !data) return this.fallback.getVenue(id);

      return {
        id: data.id,
        name: data.name,
        address: data.address,
        latitude: data.latitude,
        longitude: data.longitude,
        websiteUrl: data.website_url,
        cuisine: data.cuisine_type,
        tags: data.tags,
        isVegan: data.classification === "100_percent_vegan",
        isVegetarian: data.classification === "vegetarian",
        isFeatured: isFeaturedRow(data),
        status: data.status,
        version: data.version,
        rating: data.rating,
        openingHours: data.opening_hours,
        imageUrl: data.image_url,
        mapUrl: `https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}`,
        provider: "curated",
      };
    } catch {
      return this.fallback.getVenue(id);
    }
  }

  async isTombstone(id: string, name?: string): Promise<boolean> {
    try {
      const { data } = await this.client
        .from("venues")
        .select("id")
        .eq("id", id)
        .eq("status", "permanently_closed")
        .maybeSingle();

      if (data) return true;

      const { data: mapping } = await this.client
        .from("venue_external_mappings")
        .select("venue_id")
        .eq("external_id", id)
        .eq("is_blacklisted", true)
        .maybeSingle();

      if (mapping) return true;
    } catch {
      // Fallback on in-memory heuristics
    }

    return this.fallback.isTombstone(id, name);
  }

  async searchVenues(options: VenueSearchOptions): Promise<VenueRecord[]> {
    try {
      let query = this.client
        .from("venues")
        .select("*")
        .neq("status", "permanently_closed");

      if (!options.includeUnderReview) {
        query = query.neq("status", "under_review");
      }

      if (options.cityHub) {
        query = query.eq("city_hub", options.cityHub);
      }

      if (options.query) {
        query = query.ilike("name", `%${options.query}%`);
      }

      const { data, error } = await query.limit(50);
      if (error || !data || data.length === 0) {
        return this.fallback.searchVenues(options);
      }

      return data.map((row) => ({
        id: row.id,
        name: row.name,
        address: row.address,
        latitude: row.latitude,
        longitude: row.longitude,
        websiteUrl: row.website_url,
        mapUrl: `https://www.openstreetmap.org/?mlat=${row.latitude}&mlon=${row.longitude}`,
        cuisine: row.cuisine_type,
        tags: row.tags,
        isVegan: row.classification === "100_percent_vegan",
        isVegetarian: row.classification === "vegetarian",
        isFeatured: isFeaturedRow(row),
        status: row.status,
        version: row.version,
        rating: row.rating,
        openingHours: row.opening_hours,
        imageUrl: row.image_url,
        provider: "curated",
      }));
    } catch {
      return this.fallback.searchVenues(options);
    }
  }

  async getCuratedVenues(hub?: string): Promise<VenueRecord[]> {
    return this.fallback.getCuratedVenues(hub);
  }
}

let activeVenueStore: VenueStore | undefined;

export function getVenueStore(): VenueStore {
  if (activeVenueStore) return activeVenueStore;

  const client = getSupabaseClient();
  if (client) {
    activeVenueStore = new SupabaseVenueStore(client, new MemoryVenueStore());
  } else {
    activeVenueStore = new MemoryVenueStore();
  }

  return activeVenueStore;
}
