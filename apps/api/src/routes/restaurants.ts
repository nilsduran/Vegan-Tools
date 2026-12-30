/**
 * @file restaurants.ts
 * @description API endpoints for discovering, searching, and detailing vegan & vegan-friendly restaurants.
 * Orchestrates multi-provider geospatial search (Geoapify, Photon, Nominatim, Overpass, a bundled Overture list),
 * curated datasets,
 * opening hours evaluation, and website domain resolution.
 */

import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  restaurantCandidateSchema,
  type RestaurantCandidate,
  evaluateOpeningHours,
  isPermanentlyClosedVenue,
  normalizeOpeningHours,
  addRestaurantRequestSchema,
  restaurantEditRequestSchema,
  shortAddress,
  townWithArea,
} from "@vegan-tools/domain";
import { withExternalRating } from "@vegan-tools/domain/external-rating-sources";
import { getVenueStore } from "../venue-store.js";
import { KnownRestaurants } from "../known-restaurants.js";
import { CURATED_RESTAURANTS, SEARCHABLE_RESTAURANTS, confirmedVenueOf, findCuratedVenue, isSamePlace, normalizeVenueName } from "../curated-restaurants.js";
import {
  type RestaurantWebsiteFinder,
  isPlausibleOfficialWebsite,
} from "../restaurant-website-finder.js";
import type { RestaurantMenuCache } from "../restaurant-menu-cache.js";
import {
  CommunityEdits,
  createCommunityEdits,
  DAILY_EDIT_LIMIT,
  type EditChanges,
  type EditSnapshot,
  type NewPlaceEdit,
  type PlaceDiet,
} from "../community-edits.js";
import { findSharedMenu } from "../shared-menu.js";
import { MAX_LISTED, PlacesIndex } from "../places-index.js";
import { coreName, searchText } from "../search-text.js";
import { authenticateRequest, createTokenVerifier, type TokenVerifier } from "../auth.js";
import { usageCounters } from "../usage-counters.js";

export function cleanShortAddress(
  formattedAddress?: string,
  street?: string,
  housenumber?: string,
  city?: string,
): string {
  if (street && city) {
    const st = housenumber ? `${street}, ${housenumber}` : street;
    return shortAddress(`${st}, ${city}`);
  }
  return shortAddress(formattedAddress) || city || "";
}

/** The structured address Nominatim returns with `addressdetails=1`. */
export type NominatimAddress = Record<string, string | undefined>;

/**
 * "Street, number, town" from Nominatim. Its `display_name` is one long list (name, number, street,
 * neighbourhood, district, city, county, province, region…): shortening that text to its first and
 * last parts left "Honest Greens, Catalunya" for every branch of a chain.
 */
export function nominatimShortAddress(address: NominatimAddress | undefined, displayName: string): string {
  if (!address) return cleanShortAddress(displayName);
  const street = address.road ?? address.pedestrian ?? address.square ?? address.footway ?? address.path ?? address.place;
  const town = address.city ?? address.town ?? address.village ?? address.municipality ?? address.hamlet;
  const area = address.neighbourhood ?? address.quarter ?? address.suburb ?? address.city_district;
  const streetWithNumber = street && address.house_number ? `${street}, ${address.house_number}` : street;
  const parts = [streetWithNumber ?? area, town].filter(Boolean);
  return parts.length > 0 ? shortAddress(parts.join(", ")) : cleanShortAddress(displayName);
}

/** A Geoapify venue's address without the venue's own name, which `formatted` starts with. */
function geoapifyVenueAddress(props: {
  name?: string;
  formatted?: string;
  address_line1?: string;
  address_line2?: string;
  street?: string;
  housenumber?: string;
  city?: string;
}): string {
  const text = props.address_line1 === props.name && props.address_line2 ? props.address_line2 : props.formatted;
  return cleanShortAddress(text, props.street, props.housenumber, props.city);
}

/** Beyond this distance a result only counts if the search clearly asks for that place. */
const NEARBY_KM = 150;

/** Geoapify and Nominatim score how well known a place is, 0–1: Girona 0.64, Vic 0.59, a hamlet 0.1–0.55. */
const WELL_KNOWN_IMPORTANCE = 0.6;
/** Above this, a distant place is a real town and not a hamlet that happens to share the name. */
const TOWN_IMPORTANCE = 0.35;
/** Photon gives the kind of place instead of a score. */
const PHOTON_IMPORTANCE: Record<string, number> = { city: WELL_KNOWN_IMPORTANCE, town: TOWN_IMPORTANCE };

function isHttpsUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 6371e3 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** A name in any alphabet, without Latin accents, spaces or punctuation (unless it has nothing else: "🌱"). */
const compactVenueName = (name: string) => normalizeVenueName(name).replaceAll(" ", "") || name.trim();
const compactCoreName = (name: string) => searchText(coreName(name)).replaceAll(" ", "");

/**
 * The bundled list often puts a place some metres away from where the other providers do, and calls it
 * "Restaurante Bella's" where they say "Bella's".
 */
function isSameAsListed(a: RestaurantCandidate, b: RestaurantCandidate, meters: number): boolean {
  if ((a.provider === "overture") === (b.provider === "overture") || meters > 100) return false;
  // A town or a neighbourhood is never the same as a venue with its name.
  if (a.placeType === "city" || b.placeType === "city") return false;
  const name = compactCoreName(a.name);
  return name.length >= 3 && name === compactCoreName(b.name);
}

export function deduplicateRestaurants(candidates: RestaurantCandidate[]): RestaurantCandidate[] {
  const result: RestaurantCandidate[] = [];

  for (const incoming of candidates) {
    const incomingNorm = compactVenueName(incoming.name);
    if (!incomingNorm) continue;

    let matchedIndex = -1;
    for (let i = 0; i < result.length; i++) {
      const existing = result[i]!;
      if (existing.id === incoming.id) {
        matchedIndex = i;
        break;
      }

      const existingNorm = compactVenueName(existing.name);
      const distMeters = haversineMeters(
        existing.latitude,
        existing.longitude,
        incoming.latitude,
        incoming.longitude,
      );

      // Deduplicate if places are within 35 meters and names match or share a significant substring
      const nameMatches =
        existingNorm === incomingNorm ||
        (existingNorm.length >= 4 &&
          incomingNorm.length >= 4 &&
          (existingNorm.includes(incomingNorm) || incomingNorm.includes(existingNorm)));

      if ((distMeters <= 35 && nameMatches) || isSameAsListed(existing, incoming, distMeters)) {
        matchedIndex = i;
        break;
      }
    }

    if (matchedIndex >= 0) {
      const existing = result[matchedIndex]!;
      const prefersIncoming = incoming.provider === "curated" && existing.provider !== "curated";
      // "Hummus" next to "Hummus Vegan" may be another place: only one is shown, but it does not
      // take the other's diet, website or hours.
      const distMeters = haversineMeters(existing.latitude, existing.longitude, incoming.latitude, incoming.longitude);
      if (
        existing.id !== incoming.id &&
        compactVenueName(existing.name) !== incomingNorm &&
        !isSameAsListed(existing, incoming, distMeters)
      ) {
        if (prefersIncoming) result[matchedIndex] = { ...incoming };
        continue;
      }

      const merged: RestaurantCandidate = {
        ...(prefersIncoming ? incoming : existing),
        websiteUrl: existing.websiteUrl || incoming.websiteUrl,
        openingHours: existing.openingHours || incoming.openingHours,
        rating: existing.rating ?? incoming.rating,
        cuisine: existing.cuisine || incoming.cuisine,
        isVegan: existing.isVegan || incoming.isVegan,
        isVegetarian: existing.isVegetarian || incoming.isVegetarian,
        isOpenNow: existing.isOpenNow !== undefined ? existing.isOpenNow : incoming.isOpenNow,
        tags: Array.from(new Set([...(existing.tags || []), ...(incoming.tags || [])])),
      };
      result[matchedIndex] = merged;
    } else {
      result.push({ ...incoming });
    }
  }

  return result;
}

function listValues(value: string): string[] {
  return value
    .split(/[;,]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function inferTagsAndVegan(input: {
  name: string;
  cuisine?: string;
  osm_key?: string;
  osm_value?: string;
  type?: string;
  vegan?: string;
  vegetarian?: string;
  latitude?: number;
  longitude?: number;
}) {
  const tags = new Set<string>();
  const nameLower = input.name.toLowerCase();
  const cuisineLower = (input.cuisine ?? "").toLowerCase();
  const typeLower = (input.osm_value ?? input.type ?? "").toLowerCase();
  const veganLower = (input.vegan ?? "").toLowerCase();
  const vegetarianLower = (input.vegetarian ?? "").toLowerCase();
  const allText = `${nameLower} ${cuisineLower} ${typeLower} ${veganLower} ${vegetarianLower}`;

  // Cross-match against the curated catalog for rich metadata inheritance (same place only).
  const curatedMatch =
    typeof input.latitude === "number" && typeof input.longitude === "number"
      ? findCuratedVenue(input.name, { latitude: input.latitude, longitude: input.longitude })
      : undefined;

  // Only the catalog and the places that say it themselves are 100 % vegan. OpenStreetMap's
  // diet:vegan=only and cuisine=vegan can be wrong, so alone they mean vegan options.
  const cuisineValues = listValues(cuisineLower);
  const isVegan =
    curatedMatch?.isVegan ??
    (typeof input.latitude === "number" && typeof input.longitude === "number" &&
      Boolean(confirmedVenueOf({ id: "", name: input.name, latitude: input.latitude, longitude: input.longitude })));

  const isVegetarian =
    curatedMatch?.isVegetarian ??
    (isVegan ||
      vegetarianLower === "only" ||
      (cuisineValues.includes("vegetarian") && cuisineValues.every((value) => value === "vegetarian" || value === "vegan")));

  if (curatedMatch?.tags) {
    for (const t of curatedMatch.tags) tags.add(t);
  }

  if (isVegan) tags.add("vegan");
  if (isVegetarian) tags.add("vegetarian");
  if (
    !isVegan &&
    (["only", "yes", "limited"].includes(veganLower) || cuisineValues.includes("vegan"))
  ) {
    tags.add("vegan_options");
  }

  if (
    typeLower === "restaurant" ||
    typeLower === "fast_food" ||
    typeLower === "food_court" ||
    allText.includes("restaurant") ||
    allText.includes("restaurante") ||
    allText.includes("bistrot") ||
    allText.includes("bistro") ||
    allText.includes("menjar") ||
    input.osm_key === "amenity"
  ) {
    tags.add("restaurant");
  }
  if (
    allText.includes("cafe") ||
    allText.includes("cafeteria") ||
    allText.includes("coffee") ||
    allText.includes("bakery") ||
    allText.includes("pastisseria") ||
    allText.includes("pasteleria") ||
    allText.includes("panaderia") ||
    allText.includes("forn") ||
    allText.includes("donut") ||
    typeLower === "cafe" ||
    typeLower === "coffee_shop" ||
    typeLower === "bakery" ||
    typeLower === "pastry"
  ) {
    tags.add("cafe_bakery");
  }
  if (
    allText.includes("italian") ||
    allText.includes("italia") ||
    allText.includes("italiano") ||
    allText.includes("pizza") ||
    allText.includes("pizzeria") ||
    allText.includes("pasta") ||
    allText.includes("trattoria") ||
    cuisineLower.includes("pizza") ||
    cuisineLower.includes("italian")
  ) {
    tags.add("italian");
  }
  if (
    allText.includes("asian") ||
    allText.includes("asiatic") ||
    allText.includes("asiatico") ||
    allText.includes("japanese") ||
    allText.includes("japones") ||
    allText.includes("sushi") ||
    allText.includes("ramen") ||
    allText.includes("chinese") ||
    allText.includes("chines") ||
    allText.includes("chino") ||
    allText.includes("china") ||
    allText.includes("xines") ||
    allText.includes("xina") ||
    allText.includes("cantones") ||
    allText.includes("dumpling") ||
    allText.includes("dim sum") ||
    allText.includes("gyoza") ||
    allText.includes("thai") ||
    allText.includes("vietnam") ||
    allText.includes("korean") ||
    allText.includes("oriental") ||
    allText.includes("wok")
  ) {
    tags.add("asian");
  }
  if (
    allText.includes("chinese") ||
    allText.includes("chines") ||
    allText.includes("chino") ||
    allText.includes("china") ||
    allText.includes("xines") ||
    allText.includes("xina") ||
    allText.includes("cantones") ||
    allText.includes("dumpling") ||
    allText.includes("dim sum")
  ) {
    tags.add("chinese");
  }
  if (
    allText.includes("mediterranean") ||
    allText.includes("mediterrani") ||
    allText.includes("mediterraneo") ||
    allText.includes("tapas") ||
    allText.includes("tapes") ||
    allText.includes("paella") ||
    allText.includes("arros") ||
    allText.includes("platets")
  ) {
    tags.add("mediterranean");
  }
  if (
    allText.includes("gelat") ||
    allText.includes("gelats") ||
    allText.includes("ice cream") ||
    allText.includes("ice_cream") ||
    allText.includes("helado") ||
    allText.includes("heladeria") ||
    allText.includes("gelateria") ||
    typeLower === "ice_cream"
  ) {
    tags.add("ice_cream");
  }
  if (
    allText.includes("burger") ||
    allText.includes("hamburgues") ||
    allText.includes("junk food") ||
    cuisineLower.includes("burger")
  ) {
    tags.add("burger");
  }
  if (
    allText.includes("catalan") ||
    allText.includes("catalana") ||
    allText.includes("catalunya") ||
    allText.includes("cuina catalana") ||
    allText.includes("masia") ||
    allText.includes("calçots") ||
    allText.includes("brasa") ||
    allText.includes("can ") ||
    allText.includes("cal ")
  ) {
    tags.add("catalan");
  }
  if (
    allText.includes("gluten") ||
    allText.includes("celiac") ||
    allText.includes("celíac") ||
    allText.includes("sense gluten") ||
    allText.includes("sin gluten") ||
    allText.includes("gluten_free") ||
    allText.includes("gluten-free")
  ) {
    tags.add("gluten_free");
  }
  if (allText.includes("halal")) {
    tags.add("halal");
  }
  if (
    allText.includes("indian") ||
    allText.includes("indi") ||
    allText.includes("curry") ||
    allText.includes("tandoori") ||
    allText.includes("india") ||
    allText.includes("masala")
  ) {
    tags.add("indian");
  }
  if (
    allText.includes("fish and chips") ||
    allText.includes("fish & chips") ||
    allText.includes("chippy")
  ) {
    tags.add("fish_and_chips");
  }
  if (
    allText.includes("kebab") ||
    allText.includes("doner") ||
    allText.includes("döner") ||
    allText.includes("turkish") ||
    allText.includes("shawarma") ||
    cuisineLower.includes("kebab") ||
    cuisineLower.includes("turkish")
  ) {
    tags.add("kebab");
  }

  let inferredCuisine = curatedMatch?.cuisine ?? input.cuisine;
  if (!inferredCuisine) {
    if (tags.has("chinese")) inferredCuisine = "chinese";
    else if (tags.has("italian")) inferredCuisine = "italian";
    else if (tags.has("asian")) inferredCuisine = "asian";
    else if (tags.has("mediterranean")) inferredCuisine = "mediterranean";
    else if (tags.has("burger")) inferredCuisine = "burger";
    else if (tags.has("kebab")) inferredCuisine = "kebab";
    else if (tags.has("catalan")) inferredCuisine = "catalan";
    else if (tags.has("indian")) inferredCuisine = "indian";
    else if (tags.has("ice_cream")) inferredCuisine = "ice_cream";
    else if (tags.has("cafe_bakery")) inferredCuisine = "cafe_bakery";
    else if (tags.has("fish_and_chips")) inferredCuisine = "fish_and_chips";
    else if (tags.has("restaurant")) inferredCuisine = "restaurant";
    else if (typeLower.includes("bar") || typeLower.includes("pub")) inferredCuisine = "bar";
    else if (typeLower.includes("cafe") || typeLower.includes("bakery")) inferredCuisine = "cafe_bakery";
    else inferredCuisine = "restaurant";
  }

  if (tags.size === 0) {
    if (typeLower.includes("cafe") || typeLower.includes("bakery")) tags.add("cafe_bakery");
    else if (typeLower.includes("bar") || typeLower.includes("pub")) tags.add("bar");
    else tags.add("restaurant");
  }

  return {
    tags: Array.from(tags),
    isVegan: isVegan || undefined,
    isVegetarian: isVegetarian || undefined,
    cuisine: inferredCuisine,
    rating: curatedMatch?.rating,
  };
}

async function fetchOverpassRestaurants(
  lat: number,
  lon: number,
  radiusMeters: number,
  bbox?: [number, number, number, number],
  signal?: AbortSignal,
): Promise<RestaurantCandidate[]> {
  const radius = Math.min(Math.max(radiusMeters, 500), 10_000);
  const spatialFilter = bbox
    ? `(${bbox[1]},${bbox[0]},${bbox[3]},${bbox[2]})`
    : `(around:${radius},${lat},${lon})`;
  const query = `[out:json][timeout:8];(node["amenity"~"restaurant|cafe|fast_food|bar|bistro|pub|ice_cream|bakery|food_court"]${spatialFilter};way["amenity"~"restaurant|cafe|fast_food|bar|bistro|pub|ice_cream|bakery|food_court"]${spatialFilter};node["shop"~"bakery|pastry|deli"]${spatialFilter};way["shop"~"bakery|pastry|deli"]${spatialFilter};node["diet:vegan"]${spatialFilter};way["diet:vegan"]${spatialFilter};node["diet:vegetarian"]${spatialFilter};way["diet:vegetarian"]${spatialFilter};);out center 250;`;

  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent":
            process.env.NOMINATIM_USER_AGENT ??
            process.env.OFF_USER_AGENT ??
            "VeganTools/0.1 (https://nilsduran.github.io)",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: signal || AbortSignal.timeout(6_000),
      });

      if (!response.ok) continue;
      const data = (await response.json()) as {
        elements?: Array<{
          type: "node" | "way" | "relation";
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };

      const results: RestaurantCandidate[] = [];
      for (const el of data.elements ?? []) {
        const tags = el.tags;
        if (!tags || !tags.name) continue;
        const elemLat = el.lat ?? el.center?.lat;
        const elemLon = el.lon ?? el.center?.lon;
        if (typeof elemLat !== "number" || typeof elemLon !== "number") continue;

        const streetAddress = [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(", ");
        const locality = tags["addr:city"] || tags["addr:town"] || tags["addr:village"] || "";
        const fullAddress = [streetAddress, locality, tags["addr:postcode"], tags["addr:country"]].filter(Boolean).join(", ");

        const website = tags.website || tags["contact:website"] || tags.url;
        let websiteUrl: string | undefined;
        try {
          if (website) {
            const parsed = new URL(website.startsWith("http") ? website : `https://${website}`);
            if (["http:", "https:"].includes(parsed.protocol)) {
              websiteUrl = parsed.toString();
            }
          }
        } catch {
          websiteUrl = undefined;
        }

        const inferred = inferTagsAndVegan({
          name: tags.name,
          cuisine: tags.cuisine,
          vegan: tags["diet:vegan"],
          vegetarian: tags["diet:vegetarian"],
          latitude: elemLat,
          longitude: elemLon,
          osm_key: "amenity",
          osm_value: tags.amenity || tags.shop,
        });

        results.push({
          id: `osm-${el.type.charAt(0).toUpperCase()}-${el.id}`,
          name: tags.name,
          address: shortAddress(fullAddress),
          latitude: elemLat,
          longitude: elemLon,
          websiteUrl,
          mapUrl: `https://www.openstreetmap.org/?mlat=${elemLat}&mlon=${elemLon}#map=17/${elemLat}/${elemLon}`,
          provider: "openstreetmap" as const,
          cuisine: inferred.cuisine,
          tags: inferred.tags,
          isVegan: inferred.isVegan,
          isVegetarian: inferred.isVegetarian,
          rating: inferred.rating,
          openingHours: tags.opening_hours,
          isOpenNow: evaluateOpeningHours(tags.opening_hours),
        });
      }

      if (results.length > 0) {
        return results;
      }
    } catch {
      // try next endpoint
    }
  }
  return [];
}

export interface RestaurantRoutesOptions {
  restaurantWebsiteFinder: RestaurantWebsiteFinder;
  restaurantMenuCache?: RestaurantMenuCache;
  verifyToken?: TokenVerifier;
  knownRestaurants?: KnownRestaurants;
  communityEdits?: CommunityEdits;
  placesIndex?: PlacesIndex;
}

function isRestaurantLike(value: unknown): value is RestaurantCandidate {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<RestaurantCandidate>;
  return typeof candidate.name === "string" && typeof candidate.latitude === "number" && typeof candidate.longitude === "number";
}

/**
 * A response as everyone sees it: people's corrections and external ratings on a restaurant, a list of
 * them, or the `results` / `restaurants` list of a response. Lists lose the places that have closed.
 */
export function presentRestaurants(payload: unknown, edits: EditSnapshot): unknown {
  if (Array.isArray(payload)) {
    return payload.flatMap((item) => {
      if (!isRestaurantLike(item)) return [item];
      const { restaurant, closed } = edits.place(item);
      return closed ? [] : [withExternalRating(restaurant)];
    });
  }
  if (!payload || typeof payload !== "object") return payload;
  if (isRestaurantLike(payload)) return withExternalRating(edits.place(payload).restaurant);
  const record = payload as Record<string, unknown>;
  let changed: Record<string, unknown> | undefined;
  for (const key of ["results", "restaurants"]) {
    if (Array.isArray(record[key])) {
      changed ??= { ...record };
      changed[key] = presentRestaurants(record[key], edits);
    }
  }
  return changed ?? payload;
}

/** Searches for any place to eat, not for a name. */
const GENERIC_QUERIES = ["vegan", "vegà", "restaurant", "restaurants", "bar", "cafe", "food", "menjar"];

type SearchQuery = { q?: string; latitude?: string; longitude?: string; radius?: string; bbox?: string };

/** The restaurants added by people that answer a search and that no provider has returned. */
export function addedMatches(query: SearchQuery, found: unknown[], edits: EditSnapshot): RestaurantCandidate[] {
  const text = query.q?.trim().toLowerCase() ?? "";
  const generic = GENERIC_QUERIES.includes(text);
  const words = normalizeVenueName(text).split(" ").filter(Boolean);
  const bbox = query.bbox?.split(",").map(Number);
  const latitude = query.latitude ? Number(query.latitude) : NaN;
  const longitude = query.longitude ? Number(query.longitude) : NaN;
  const hasLocation = Number.isFinite(latitude) && Number.isFinite(longitude);
  const reach = generic ? Number(query.radius) || 5_000 : NEARBY_KM * 1_000;

  return edits.added().filter((place) => {
    const shown = edits.place(place).restaurant;
    if (bbox?.length === 4 && bbox.every(Number.isFinite)) {
      const [west, south, east, north] = bbox as [number, number, number, number];
      if (place.longitude < west || place.longitude > east || place.latitude < south || place.latitude > north) return false;
    } else if (hasLocation) {
      if (haversineMeters(latitude, longitude, place.latitude, place.longitude) > reach) return false;
    } else if (generic) {
      return false;
    }
    if (!generic) {
      const target = normalizeVenueName(`${shown.name} ${shown.address}`);
      if (words.length === 0 || !words.every((word) => target.includes(word))) return false;
    }
    return !found.some((item) => isRestaurantLike(item) && isSamePlace(item, place));
  });
}

/** Short, so that a correction reaches everyone soon. */
const SHARED_DATA_CACHE = "public, max-age=60";

export async function restaurantRoutes(
  app: FastifyInstance,
  options: RestaurantRoutesOptions,
) {
  const { restaurantWebsiteFinder, restaurantMenuCache } = options;
  const verifyToken = options.verifyToken ?? createTokenVerifier();
  const knownRestaurants = options.knownRestaurants ?? new KnownRestaurants();
  const placesIndex = options.placesIndex ?? new PlacesIndex(() => "");

  const communityEdits = options.communityEdits ?? createCommunityEdits();
  const currentEdits = (request: FastifyRequest) =>
    communityEdits.current((error) => request.log.error({ error }, "Community edits could not be read"));

  // Every restaurant these routes return gets people's corrections and its external rating, whatever
  // provider found it. The search cache and the known restaurants keep what the provider said.
  app.addHook("preSerialization", async (request, _reply, payload) => {
    if (!request.url.startsWith("/v1/restaurants")) return payload;
    const edits = await currentEdits(request);
    if (request.routeOptions.url !== "/v1/restaurants/search" || !Array.isArray(payload)) {
      return presentRestaurants(payload, edits);
    }
    const query = request.query as SearchQuery;
    const added = addedMatches(query, payload, edits);
    const byName = !GENERIC_QUERIES.includes(query.q?.trim().toLowerCase() ?? "");
    return presentRestaurants(byName ? [...added, ...payload] : [...payload, ...added], edits);
  });

  /** Saves a change, or says why it could not. It does not send the answer: awaiting a Fastify reply gives undefined. */
  async function saveEdit(request: FastifyRequest, edit: NewPlaceEdit) {
    try {
      if (await communityEdits.add(edit)) return undefined;
    } catch (error) {
      request.log.error({ error, placeId: edit.place.id }, "Community edit could not be saved");
      return { status: 503, code: "EDIT_NOT_SAVED", message: "Your change could not be saved. Please try again." };
    }
    return {
      status: 429,
      code: "DAILY_LIMIT",
      message: `You have reached the limit of ${DAILY_EDIT_LIMIT} changes a day. Please try again tomorrow.`,
    };
  }

  // Restaurant menu endpoint
  app.get<{ Params: { id: string } }>("/v1/restaurants/:id/menu", async (request, reply) => {
    try {
      const shared = await findSharedMenu(request.params.id, restaurantMenuCache, await currentEdits(request), knownRestaurants.get(request.params.id));
      usageCounters.increment(shared ? "menus.cache.hit" : "menus.cache.miss");
      if (shared) {
        reply.header("Cache-Control", SHARED_DATA_CACHE);
        return shared.menu;
      }
    } catch (error) {
      request.log.warn({ error }, "Shared menu cache read failed");
    }

    return reply.code(404).send({
      code: "MENU_NOT_FOUND",
      message: "No menu available for this restaurant yet.",
    });
  });

  const restaurantSearchCache = new Map<
    string,
    { expiresAt: number; results: RestaurantCandidate[] }
  >();

  let lastNominatimRequestAt = 0;
  const waitForNominatim = async () => {
    const remaining = 1_000 - (Date.now() - lastNominatimRequestAt);
    if (remaining > 0) {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, remaining));
    }
    lastNominatimRequestAt = Date.now();
  };

  let geoapifyDisabledUntil = 0;

  // Curated restaurants endpoint
  app.get<{
    Querystring: {
      latitude?: string;
      longitude?: string;
      limit?: string;
    };
  }>(
    "/v1/restaurants/curated",
    async (request, reply) => {
      reply.header("Cache-Control", SHARED_DATA_CACHE);
      const latitude = Number(request.query.latitude);
      const longitude = Number(request.query.longitude);
      const limit = Math.min(Math.max(Number(request.query.limit) || 20, 1), 50);
      const hasLocation =
        Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
        Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;

      // The starting view of the home page and the map: featured places only.
      const edits = await currentEdits(request);
      const activeCurated = CURATED_RESTAURANTS.filter(
        (r) => edits.place(r).restaurant.isFeatured && !isPermanentlyClosedVenue(r),
      );

      if (!hasLocation) {
        return activeCurated.slice(0, limit).map((r) => ({
          ...r,
          isOpenNow: evaluateOpeningHours(r.openingHours),
        }));
      }

      // Calculate distance in km to each curated place
      const withDistance = activeCurated.map((r) => {
        const dLat = ((r.latitude - latitude) * Math.PI) / 180;
        const dLng = ((r.longitude - longitude) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos((latitude * Math.PI) / 180) *
            Math.cos((r.latitude * Math.PI) / 180) *
            Math.sin(dLng / 2) *
            Math.sin(dLng / 2);
        const distKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return { r, distKm };
      }).sort((a, b) => a.distKm - b.distKm);

      // Return only venues within regional reach (max 50 km) or the 5 closest within 100km
      const nearby = withDistance.filter((item) => item.distKm <= 55);
      const candidates = nearby.length > 0 ? nearby : withDistance.filter((item) => item.distKm <= 120).slice(0, 6);
      return candidates.slice(0, limit).map((item) => ({
        ...item.r,
        isOpenNow: evaluateOpeningHours(item.r.openingHours),
      }));
    },
  );

  // The app carries the curated places with it: this is what people have changed about them.
  app.get("/v1/restaurants/curated/changes", async (request, reply) => {
    reply.header("Cache-Control", SHARED_DATA_CACHE);
    const edits = await currentEdits(request);
    const changed = CURATED_RESTAURANTS.filter((venue) => edits.hasEdits(venue));
    return {
      closed: changed.filter((venue) => edits.place(venue).closed).map(({ id }) => id),
      restaurants: changed,
    };
  });

  // Restaurant search endpoint
  app.get<{
    Querystring: {
      q?: string;
      near?: string;
      autocomplete?: string;
      sessionToken?: string;
      latitude?: string;
      longitude?: string;
      radius?: string;
      bbox?: string;
    };
  }>(
    "/v1/restaurants/search",
    async (request, reply) => {
      const query = request.query.q?.trim();
      if (!query || query.length < 2) {
        return reply.code(400).send({
          code: "QUERY_REQUIRED",
          message: "Enter at least two characters of the restaurant name.",
        });
      }

      const geoapifyKey = process.env.GEOAPIFY_API_KEY?.trim();
      const defaultNear =
        process.env.DEFAULT_RESTAURANT_NEAR?.trim() || "Barcelona";
      const latitude = Number(request.query.latitude);
      const longitude = Number(request.query.longitude);
      const hasLocation =
        Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
        Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
      const requestedRadius = Number(request.query.radius);
      const radiusMeters =
        Number.isFinite(requestedRadius) && requestedRadius >= 100 && requestedRadius <= 100_000
          ? requestedRadius
          : 5_000;
      const radiusKm = radiusMeters / 1_000;

      let parsedBbox: [number, number, number, number] | undefined; // [minLon, minLat, maxLon, maxLat]
      if (request.query.bbox) {
        const parts = request.query.bbox.split(",").map(Number);
        if (parts.length === 4 && parts.every((p) => Number.isFinite(p))) {
          parsedBbox = [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
        }
      }

      const cacheKey = [
        geoapifyKey ? "geoapify" : "openstreetmap",
        request.query.autocomplete === "true" ? "autocomplete" : "search",
        query.toLocaleLowerCase(),
        request.query.near?.trim().toLocaleLowerCase() ?? "",
        hasLocation ? `${latitude.toFixed(5)},${longitude.toFixed(5)}` : "",
        hasLocation ? String(Math.round(radiusMeters / 250) * 250) : "",
        parsedBbox
          ? parsedBbox.map((b) => b.toFixed(5)).join(",")
          : (request.query.bbox ?? ""),
      ].join("|");
      const cachedSearch = restaurantSearchCache.get(cacheKey);
      if (cachedSearch && cachedSearch.expiresAt > Date.now()) {
        return cachedSearch.results;
      }
      let inferredTextNear = "";
      let inferredRestaurantQuery = query;
      if (
        request.query.autocomplete !== "true" &&
        !request.query.near?.trim() &&
        !hasLocation &&
        !parsedBbox &&
        !query.includes(",")
      ) {
        const words = query.split(/\s+/).filter(Boolean);
        if (words.length >= 3) {
          for (const suffixLength of [2, 1]) {
            if (words.length <= suffixLength) continue;
            const possibleLocality = words.slice(-suffixLength).join(" ");
            try {
              const localityUrl = new URL(
                "https://nominatim.openstreetmap.org/search",
              );
              localityUrl.search = new URLSearchParams({
                q: possibleLocality,
                format: "jsonv2",
                limit: "1",
                addressdetails: "0",
                layer: "address",
              }).toString();
              const localityResponse = await fetch(localityUrl, {
                headers: {
                  "User-Agent":
                    process.env.NOMINATIM_USER_AGENT ??
                    process.env.OFF_USER_AGENT ??
                    "VeganTools/0.1 (https://nilsduran.github.io)",
                  Accept: "application/json",
                },
                signal: AbortSignal.timeout(1_500),
              });
              if (!localityResponse.ok) continue;
              const localities = (await localityResponse.json()) as Array<{
                addresstype?: string;
                type?: string;
              }>;
              const localityType =
                localities[0]?.addresstype ?? localities[0]?.type;
              if (
                localityType &&
                ["city", "town", "village", "municipality"].includes(localityType)
              ) {
                inferredTextNear = possibleLocality;
                inferredRestaurantQuery = words.slice(0, -suffixLength).join(" ");
                break;
              }
            } catch {
              // Location inference is optional; normal provider search remains available.
            }
          }
        }
      }
      const isGenericQuery = GENERIC_QUERIES.includes(query.trim().toLowerCase());
      const commaParts = query.split(",").map((part) => part.trim()).filter(Boolean);
      const hasExplicitCity = Boolean(request.query.near?.trim() || commaParts.length > 1 || inferredTextNear);
      
      const isWithinLocation = (candLat: number, candLon: number): boolean => {
        if (parsedBbox) {
          const [minLon, minLat, maxLon, maxLat] = parsedBbox;
          return candLon >= minLon && candLat >= minLat && candLon <= maxLon && candLat <= maxLat;
        }
        if (!hasLocation || hasExplicitCity) return true;
        const dLat = (candLat - latitude) * (Math.PI / 180);
        const dLon = (candLon - longitude) * (Math.PI / 180);
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos(latitude * (Math.PI / 180)) *
            Math.cos(candLat * (Math.PI / 180)) *
            Math.sin(dLon / 2) ** 2;
        const distKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return isGenericQuery ? distKm <= radiusKm : distKm <= NEARBY_KM;
      };

      const normalizeText = (value: string) =>
        value.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

      const isNear = (candLat: number, candLon: number): boolean =>
        haversineMeters(latitude, longitude, candLat, candLon) <= NEARBY_KM * 1000;

      /**
       * Whether a town answers the search: a well-known one ("Londres" → London), or one with exactly
       * that name. Providers match loosely: "pizza" also returns the Italian villages of Pizzale and
       * Pizzarosto, "sushi" a hamlet in India and "burger" Bürger, in Switzerland.
       */
      const isRequestedLocality = (name: string, lat: number, lon: number, importance: number): boolean => {
        if (importance >= WELL_KNOWN_IMPORTANCE) return true;
        const hasThatName = normalizeText(name) === normalizeText(query) || normalizeText(name) === normalizeText(commaParts[0] ?? query);
        return hasThatName && (!hasLocation || isNear(lat, lon) || importance >= TOWN_IMPORTANCE);
      };

      const keepLocality = (name: string, lat: number, lon: number, importance: number): boolean =>
        !hasLocation || hasExplicitCity || isNear(lat, lon) || isRequestedLocality(name, lat, lon, importance);

      // Loosely matching towns nearby. They do not answer a search by themselves, so they wait
      // here while the other providers look for restaurants.
      let nearbyTowns: RestaurantCandidate[] = [];

      let inferredNear: string | undefined;
      let geoapifyQuery = query;
      if (commaParts.length > 1) {
        geoapifyQuery = commaParts[0] ?? query;
        inferredNear = commaParts.slice(1).join(", ");
      } else if (inferredTextNear) {
        geoapifyQuery = inferredRestaurantQuery;
        inferredNear = inferredTextNear;
      } else if (isGenericQuery) {
        inferredNear = request.query.near?.trim() || (hasLocation ? undefined : defaultNear);
      } else {
        inferredNear = request.query.near?.trim() || undefined;
        geoapifyQuery = query;
      }

      function calculateRelevanceScore(
        searchQuery: string,
        cand: RestaurantCandidate,
        primaryNameQuery?: string,
        locationFilter?: string,
      ): number {
        const normalize = searchText;

        const qNorm = normalize(searchQuery);
        const nameNorm = normalize(cand.name);
        const addrNorm = normalize(cand.address || "");
        const primNorm = primaryNameQuery ? normalize(primaryNameQuery) : "";
        const locNorm = locationFilter ? normalize(locationFilter) : "";

        let score = 0;

        // 1. Name Match (Checking primary name query first, then full query)
        const targetNameQuery = primNorm || qNorm;
        if (nameNorm === targetNameQuery || (primNorm && nameNorm === primNorm) || nameNorm === qNorm) {
          score += 2000;
        } else if (targetNameQuery && compactCoreName(cand.name) === compactCoreName(targetNameQuery)) {
          score += 1800;
        } else if (targetNameQuery && nameNorm && (nameNorm.startsWith(targetNameQuery) || nameNorm.endsWith(targetNameQuery))) {
          score += 1200;
        } else if (targetNameQuery && nameNorm && (nameNorm.includes(targetNameQuery) || targetNameQuery.includes(nameNorm))) {
          score += 800;
        }

        // Token-level name matching
        const qWords = (targetNameQuery || qNorm).split(/[\s,]+/).filter((w) => w.length > 1);
        for (const w of qWords) {
          if (nameNorm === w) {
            score += 400;
          } else if (nameNorm.includes(w)) {
            score += 200;
          }
        }

        // 2. Location / Address matching
        if (locNorm) {
          const locWords = locNorm.split(/[\s,]+/).filter((w) => w.length > 2);
          const matchesLocation = locWords.length > 0 && locWords.every((w) => addrNorm.includes(w));
          if (matchesLocation || addrNorm.includes(locNorm)) {
            score += 600;
          }
        }

        // 3. Proximity bonus (if GPS coordinates provided and no explicit distant city filter)
        if (hasLocation && !hasExplicitCity) {
          const dLat = (cand.latitude - latitude) * (Math.PI / 180);
          const dLon = (cand.longitude - longitude) * (Math.PI / 180);
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(latitude * (Math.PI / 180)) *
              Math.cos(cand.latitude * (Math.PI / 180)) *
              Math.sin(dLon / 2) ** 2;
          const distKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

          if (distKm <= 1) score += 400;
          else if (distKm <= 5) score += 250;
          else if (distKm <= 15) score += 100;
          else if (distKm <= 50) score += 50;
        }

        // 4. Data Quality & Diet
        if (cand.websiteUrl) score += 150;
        if (cand.isVegan) score += 200;
        else if (cand.isVegetarian) score += 80;
        if (cand.rating && cand.rating >= 4) {
          score += Math.round(cand.rating * 30);
        }
        // City/locality relevance: exact match gets promoted based on hierarchical scale, partial match gets deprioritized
        if (cand.placeType === "city" || cand.placeType === "locality") {
          const isExactCityMatch = nameNorm === targetNameQuery || nameNorm === qNorm;
          if (isExactCityMatch) {
            const locKind = cand.tags?.[0] || "city";
            let localityBonus = 150;
            if (locKind === "city") localityBonus = 350;
            else if (locKind === "town") localityBonus = 250;
            else if (locKind === "village") localityBonus = 150;
            else if (locKind === "municipality") localityBonus = 100;
            else if (locKind === "suburb" || locKind === "borough") localityBonus = 50;

            score += localityBonus;
          } else {
            score -= 1500;
          }
        }

        return score;
      }

      const searchCoords = hasLocation
        ? { lat: latitude, lon: longitude }
        : parsedBbox
          ? { lat: (parsedBbox[1] + parsedBbox[3]) / 2, lon: (parsedBbox[0] + parsedBbox[2]) / 2 }
          : undefined;

      const rankAndCapRestaurants = (
        candidates: RestaurantCandidate[],
        searchQuery: string,
        isGeneric: boolean,
        primaryNameQuery?: string,
        locationFilter?: string,
      ): RestaurantCandidate[] => {
        const activeCandidates = candidates.filter((c) => !isPermanentlyClosedVenue(c));
        let sorted: RestaurantCandidate[];
        if (!isGeneric) {
          sorted = activeCandidates.sort(
            (a, b) =>
              calculateRelevanceScore(searchQuery, b, primaryNameQuery, locationFilter) -
              calculateRelevanceScore(searchQuery, a, primaryNameQuery, locationFilter),
          );
        } else {
          sorted = activeCandidates.sort((a, b) => {
            const aVegan = a.isVegan ? 2 : a.isVegetarian ? 1 : 0;
            const bVegan = b.isVegan ? 2 : b.isVegetarian ? 1 : 0;
            if (bVegan !== aVegan) return bVegan - aVegan;

            const aRating = a.rating ?? 0;
            const bRating = b.rating ?? 0;
            if (Math.abs(bRating - aRating) >= 0.5) return bRating - aRating;

            const aWeb = a.websiteUrl ? 1 : 0;
            const bWeb = b.websiteUrl ? 1 : 0;
            if (bWeb !== aWeb) return bWeb - aWeb;

            if (searchCoords) {
              const distA = haversineMeters(searchCoords.lat, searchCoords.lon, a.latitude, a.longitude);
              const distB = haversineMeters(searchCoords.lat, searchCoords.lon, b.latitude, b.longitude);
              return distA - distB;
            }
            return 0;
          });
        }
        return sorted.slice(0, 50);
      };

      const validGeoapifyCategories =
        "catering.restaurant,catering.cafe,catering.fast_food,catering.ice_cream,catering.bar,catering.pub,catering.food_court,catering.biergarten,commercial.food_and_drink.bakery";

      const normQuery = normalizeText(query);
      const queryParts = query.split(",").map((p) => p.trim()).filter(Boolean);
      const searchHead = normalizeText(queryParts[0] ?? query);

      // 1. Check curated catalog for instant high-confidence matches and local proximity
      const allCuratedMatches = SEARCHABLE_RESTAURANTS.filter((r) => {
        const rName = normalizeText(r.name);
        const rAddr = normalizeText(r.address);

        if (isGenericQuery && hasLocation && !hasExplicitCity) {
          const dLat = (r.latitude - latitude) * (Math.PI / 180);
          const dLon = (r.longitude - longitude) * (Math.PI / 180);
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(latitude * (Math.PI / 180)) *
              Math.cos(r.latitude * (Math.PI / 180)) *
              Math.sin(dLon / 2) ** 2;
          const distKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          return distKm <= radiusKm;
        }

        const queryWords = normQuery.split(/[\s,]+/).filter((w) => w.length > 2);
        const wordsMatch = queryWords.length > 0 && queryWords.every((w) => rName.includes(w) || rAddr.includes(w));
        const nameMatch = (
          rName.includes(normQuery) ||
          normQuery.includes(rName) ||
          rName.includes(searchHead) ||
          searchHead.includes(rName) ||
          (rAddr.includes(normQuery) && rName.length > 2) ||
          wordsMatch
        );
        return nameMatch;
      }).map((r) => ({
        ...r,
        isOpenNow: evaluateOpeningHours(r.openingHours),
      }));

      // From Barcelona, "pizza" must not answer with a pizzeria in Copenhagen. A distant place only
      // counts when the search gives its full name or its town ("Berlin", "vegan berlin").
      const asksForCurated = (r: RestaurantCandidate): boolean => {
        if (isWithinLocation(r.latitude, r.longitude)) return true;
        const rName = normalizeText(r.name);
        const rAddr = normalizeText(r.address);
        if (normQuery.includes(rName)) return true;
        const wordsOutsideName = normQuery.split(/[\s,]+/).filter((w) => w.length > 2 && !rName.includes(w));
        return wordsOutsideName.length > 0 && wordsOutsideName.every((w) => rAddr.includes(w));
      };
      const curatedMatches = allCuratedMatches.filter(asksForCurated);
      // Shown only when nothing else matches: a half-typed name of a place in another city.
      const distantCurated = allCuratedMatches.filter(
        (r) => !asksForCurated(r) && normalizeText(r.name).startsWith(normQuery),
      );

      // The bundled list, by name. "Pizza" from a phone means nearby; a town in the text means there.
      const listedMatches = isGenericQuery
        ? []
        : placesIndex
            .search(
              [query, request.query.near?.trim()].filter(Boolean).join(" "),
              searchCoords && { latitude: searchCoords.lat, longitude: searchCoords.lon },
              hasLocation && !hasExplicitCity ? NEARBY_KM : Infinity,
            )
            .filter((r) => !parsedBbox || isWithinLocation(r.latitude, r.longitude));

      if (geoapifyKey && Date.now() > geoapifyDisabledUntil) {
        // If specific name search: use Autocomplete endpoint for high precision POI keyword search
        // If spatial search: use Places endpoint with circle filter
        const isSpatialSearch = Boolean(parsedBbox) || (hasLocation && (isGenericQuery || Boolean(request.query.radius)));
        const url = new URL(
          isSpatialSearch
            ? "https://api.geoapify.com/v2/places"
            : "https://api.geoapify.com/v1/geocode/autocomplete",
        );

        if (isSpatialSearch) {
          url.searchParams.set("categories", validGeoapifyCategories);
          if (parsedBbox) {
            url.searchParams.set("filter", `rect:${parsedBbox[0]},${parsedBbox[1]},${parsedBbox[2]},${parsedBbox[3]}`);
          } else {
            url.searchParams.set("filter", `circle:${longitude},${latitude},${radiusMeters}`);
            url.searchParams.set("bias", `proximity:${longitude},${latitude}`);
          }
          url.searchParams.set("limit", request.query.autocomplete === "true" ? "8" : "100");
        } else {
          url.searchParams.set("text", query);
          if (hasLocation && !inferredNear && !hasExplicitCity) {
            url.searchParams.set("bias", `proximity:${longitude},${latitude}`);
          }
          url.searchParams.set("limit", request.query.autocomplete === "true" ? "8" : "20");
        }
        url.searchParams.set("apiKey", geoapifyKey);

        // The autocomplete endpoint matches the start of a name and prefers towns, so "pizza" or
        // "sushi" bring no restaurant. This endpoint finds restaurants nearby with the word in the name.
        const placesByNameUrl = new URL("https://api.geoapify.com/v2/places");
        placesByNameUrl.searchParams.set("categories", validGeoapifyCategories);
        placesByNameUrl.searchParams.set("name", coreName(query));
        placesByNameUrl.searchParams.set("filter", `circle:${longitude},${latitude},10000`);
        placesByNameUrl.searchParams.set("bias", `proximity:${longitude},${latitude}`);
        placesByNameUrl.searchParams.set("limit", request.query.autocomplete === "true" ? "8" : "20");
        placesByNameUrl.searchParams.set("apiKey", geoapifyKey);
        // The second request often takes as long as its time limit. When the bundled list has a place
        // under that name, and not a whole page of them ("sushi", "pizza"), it gets less time.
        const listedByName =
          listedMatches.length < MAX_LISTED &&
          listedMatches.some((r) => compactCoreName(r.name) === compactCoreName(geoapifyQuery));
        const requests = [url];
        if (!isSpatialSearch && hasLocation && !hasExplicitCity) requests.push(placesByNameUrl);

        try {
          type GeoapifyPayload = {
            features?: Array<{
              properties?: {
                place_id?: string;
                name?: string;
                formatted?: string;
                address_line1?: string;
                address_line2?: string;
                city?: string;
                street?: string;
                housenumber?: string;
                postcode?: string;
                state?: string;
                country?: string;
                website?: string;
                contact?: { phone?: string; website?: string };
                opening_hours?: string;
                categories?: string[];
                category?: string;
                result_type?: string;
                rank?: { importance?: number };
                datasource?: {
                  raw?: {
                    opening_hours?: string;
                    cuisine?: string;
                    "diet:vegan"?: string;
                    "diet:vegetarian"?: string;
                  };
                };
                catering?: {
                  cuisine?: string;
                  opening_hours?: string;
                  diet?: {
                    vegan?: boolean;
                    vegetarian?: boolean;
                    gluten_free?: boolean;
                  };
                };
              };
              geometry?: {
                type: "Point";
                coordinates: [number, number]; // [lon, lat]
              };
            }>;
          };
          // Both at once, and both count: the autocomplete endpoint almost always returns something,
          // so asking the second only when it returned nothing never found a place by its name.
          const answers = await Promise.allSettled(
            requests.map(async (requestUrl) => {
              const response = await fetch(requestUrl.toString(), {
                headers: {
                  Accept: "application/json",
                },
                signal: AbortSignal.timeout(listedByName && requestUrl === placesByNameUrl ? 1_500 : 3_500),
              });
              if (response.status === 429 || response.status === 401 || response.status === 403) {
                geoapifyDisabledUntil = Date.now() + 60 * 60_000;
                request.log.warn({ status: response.status }, "Geoapify quota exceeded or key invalid; disabling for 1h");
              }
              return response.ok ? ((await response.json()) as GeoapifyPayload) : undefined;
            }),
          );
          const failed = answers.find((answer) => answer.status === "rejected");
          if (failed) {
            request.log.warn({ error: failed.reason }, "A Geoapify restaurant search failed");
          }
          const features = answers.flatMap((answer) =>
            answer.status === "fulfilled" ? (answer.value?.features ?? []) : [],
          );
          if (features.length > 0) {
              const payload: GeoapifyPayload = { features };

              const candidates: RestaurantCandidate[] = (payload.features ?? [])
                .filter((f) => {
                  const props = f.properties;
                  const coords = f.geometry?.coordinates;
                  if (!props?.name || !coords || coords.length < 2 || !Number.isFinite(coords[1]) || !Number.isFinite(coords[0])) {
                    return false;
                  }

                  // Only allow dining establishments or geographic localities (cities/towns/neighborhoods)
                  const cats = props.categories ?? (props.category ? [props.category] : []);
                  const nameStr = String(props.name);
                  const nameLower = nameStr.toLowerCase();
                  const hasDiningNameKeyword = [
                    "restaurant", "restaurante", "cafe", "cafè", "café", "cafeteria", "bar", "pub",
                    "bistro", "bistrot", "bakery", "forn", "panaderia", "pizzeria", "burger", "sushi",
                    "tapas", "taverna", "taberna", "cerveceria", "gelateria", "ice cream", "heladeria",
                    "vegan", "vegà", "vegano", "vegetarian", "vegetarià", "vegetariano", "pa torrat"
                  ].some((kw) => nameLower.includes(kw));

                  const isDining =
                    cats.some((c) => c.startsWith("catering") || c.startsWith("commercial.food_and_drink")) ||
                    props.catering !== undefined ||
                    hasDiningNameKeyword;

                  const isLocality =
                    props.result_type === "city" ||
                    props.result_type === "locality" ||
                    props.result_type === "suburb" ||
                    props.result_type === "administrative" ||
                    cats.includes("administrative");

                  const isNonDiningAmenity =
                    cats.some((c) =>
                      c.includes("police") ||
                      c.includes("school") ||
                      c.includes("bank") ||
                      c.includes("parking") ||
                      c.includes("industrial")
                    );

                  if (isLocality && !isDining) {
                    return keepLocality(nameStr, coords[1], coords[0], props.rank?.importance ?? 0);
                  }
                  if (!isWithinLocation(coords[1], coords[0])) return false;

                  if ((!isDining && !isLocality) || (isNonDiningAmenity && !isDining)) {
                    return false;
                  }
                  return true;
                })
                .map((f) => {
                  const props = f.properties!;
                  const lon = f.geometry!.coordinates[0];
                  const lat = f.geometry!.coordinates[1];
                  const placeId = props.place_id || `${lat}-${lon}`;
                  const website = props.website || props.contact?.website;
                  let websiteUrl: string | undefined;
                  try {
                    if (website) {
                      const parsed = new URL(
                        website.startsWith("http") ? website : `https://${website}`,
                      );
                      if (["http:", "https:"].includes(parsed.protocol)) {
                        websiteUrl = parsed.toString();
                      }
                    }
                  } catch {
                    websiteUrl = undefined;
                  }

                  const categories = Array.isArray(props.categories) ? props.categories : [];
                  const isLocality =
                    props.result_type === "city" ||
                    props.result_type === "locality" ||
                    props.result_type === "suburb" ||
                    props.result_type === "administrative" ||
                    props.category === "administrative" ||
                    categories.includes("administrative");

                  // Geoapify turns OpenStreetMap's diet:vegan=yes ("has vegan options") and =only into
                  // the same flag. Only =only, or a curated place, is a 100 % vegan one.
                  const raw = props.datasource?.raw;
                  const known = isLocality
                    ? undefined
                    : inferTagsAndVegan({
                        name: String(props.name),
                        cuisine: raw?.cuisine ?? props.catering?.cuisine,
                        vegan: raw?.["diet:vegan"],
                        vegetarian: raw?.["diet:vegetarian"],
                        latitude: lat,
                        longitude: lon,
                      });
                  const isVegan = Boolean(known?.isVegan);
                  const isVegetarian = Boolean(known?.isVegetarian);
                  const hasVeganOptions =
                    Boolean(props.catering?.diet?.vegan) ||
                    categories.some((cat) => cat === "vegan" || cat.endsWith(".vegan"));

                  const tags = new Set<string>();
                  if (isLocality) {
                    tags.add("city");
                  } else {
                    if (isVegan) tags.add("vegan");
                    else if (hasVeganOptions) tags.add("vegan_options");
                    if (isVegetarian) tags.add("vegetarian");
                    for (const cat of categories) {
                      if (cat.includes("restaurant")) tags.add("restaurant");
                      if (cat.includes("cafe") || cat.includes("bakery")) tags.add("cafe_bakery");
                      if (cat.includes("italian") || cat.includes("pizza")) tags.add("italian");
                      if (cat.includes("asian") || cat.includes("japanese") || cat.includes("chinese")) tags.add("asian");
                      if (cat.includes("mediterranean") || cat.includes("tapas")) tags.add("mediterranean");
                      if (cat.includes("burger") || cat.includes("fast_food")) tags.add("burger");
                      if (cat.includes("ice_cream")) tags.add("ice_cream");
                      if (cat.includes("indian")) tags.add("indian");
                      if (cat.includes("gluten_free")) tags.add("gluten_free");
                    }
                  }

                  const openingHoursStr =
                    props.opening_hours ||
                    props.catering?.opening_hours ||
                    props.datasource?.raw?.opening_hours;

                  return {
                    id: `geoapify-${placeId}`,
                    name: String(props.name).trim(),
                    address: isLocality
                      ? townWithArea(String(props.name).trim(), props.state, props.country)
                      : geoapifyVenueAddress(props),
                    latitude: lat,
                    longitude: lon,
                    websiteUrl,
                    mapUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`,
                    provider: "geoapify" as const,
                    cuisine: props.catering?.cuisine,
                    tags: Array.from(tags),
                    isVegan: isVegan || undefined,
                    isVegetarian: isVegetarian || undefined,
                    openingHours: openingHoursStr,
                    isOpenNow: evaluateOpeningHours(openingHoursStr),
                    placeType: isLocality ? ("city" as const) : ("restaurant" as const),
                  };
                });

              const importanceById = new Map(
                (payload.features ?? []).map((f) => [`geoapify-${f.properties?.place_id}`, f.properties?.rank?.importance ?? 0]),
              );
              const answersSearch =
                isSpatialSearch ||
                !hasLocation ||
                hasExplicitCity ||
                candidates.some(
                  (c) =>
                    c.placeType !== "city" ||
                    isRequestedLocality(c.name, c.latitude, c.longitude, importanceById.get(c.id) ?? 0),
                );
              if (!answersSearch) nearbyTowns = [...nearbyTowns, ...candidates];

              if ((candidates.length > 0 && answersSearch) || (listedByName && !isSpatialSearch)) {
                let overpassExtras: RestaurantCandidate[] = [];
                if (isSpatialSearch && parsedBbox) {
                  try {
                    overpassExtras = await fetchOverpassRestaurants(
                      hasLocation ? latitude : (parsedBbox[1] + parsedBbox[3]) / 2,
                      hasLocation ? longitude : (parsedBbox[0] + parsedBbox[2]) / 2,
                      radiusMeters,
                      parsedBbox,
                    );
                  } catch {
                    // Optional enrichment
                  }
                }
                const basePool = isSpatialSearch
                  ? [
                      ...SEARCHABLE_RESTAURANTS.filter((r) => isWithinLocation(r.latitude, r.longitude)).map((r) => ({
                        ...r,
                        isOpenNow: evaluateOpeningHours(r.openingHours),
                      })),
                      ...candidates,
                      ...overpassExtras,
                      ...listedMatches,
                    ]
                  : [...curatedMatches, ...candidates, ...listedMatches, ...nearbyTowns];
                const deduplicated = deduplicateRestaurants(basePool);
                const scored = rankAndCapRestaurants(
                  deduplicated,
                  query,
                  isGenericQuery,
                  geoapifyQuery,
                  inferredNear,
                );
                // A search for a well-known town ("Londres") is answered by the town, before the
                // places that carry its name.
                const isAskedTown = (c: RestaurantCandidate) =>
                  c.placeType === "city" && (importanceById.get(c.id) ?? 0) >= WELL_KNOWN_IMPORTANCE;
                const ranked = [...scored.filter(isAskedTown), ...scored.filter((c) => !isAskedTown(c))];

                restaurantSearchCache.set(cacheKey, {
                  expiresAt: Date.now() + 15 * 60_000,
                  results: ranked,
                });
                return ranked;
              }
          }
        } catch (error) {
          request.log.warn(
            { error },
            "Geoapify restaurant search failed; using OpenStreetMap",
          );
        }
      }

      // 2. Spatial Overpass API query for generic area discovery
      if (isGenericQuery && (hasLocation || parsedBbox) && !hasExplicitCity) {
        try {
          const overpassResults = await fetchOverpassRestaurants(
            hasLocation ? latitude : (parsedBbox ? (parsedBbox[1] + parsedBbox[3]) / 2 : 0),
            hasLocation ? longitude : (parsedBbox ? (parsedBbox[0] + parsedBbox[2]) / 2 : 0),
            radiusMeters,
            parsedBbox,
          );
          if (overpassResults.length > 0) {
            const combined = [...curatedMatches, ...overpassResults, ...listedMatches];
            const deduplicated = deduplicateRestaurants(combined);
            const ranked = rankAndCapRestaurants(
              deduplicated,
              query,
              isGenericQuery,
              geoapifyQuery,
              inferredNear,
            );
            restaurantSearchCache.set(cacheKey, {
              expiresAt: Date.now() + 15 * 60_000,
              results: ranked,
            });
            return ranked;
          }
        } catch (overpassErr) {
          request.log.warn({ overpassErr }, "Overpass spatial search failed, falling back to Photon");
        }
      }

      // 3. Query Photon (Komoot OSM POI engine with universal coverage and soft proximity ranking)
      const photonResults: RestaurantCandidate[] = [];
      let photonAnswered = false;
      try {
        const photonUrl = new URL("https://photon.komoot.io/api/");
        const cleanQuery = isGenericQuery && !hasExplicitCity
          ? "restaurant"
          : query.replaceAll(",", " ").replace(/\s+/g, " ").trim();
        photonUrl.searchParams.set("q", cleanQuery);
        photonUrl.searchParams.set("limit", "50");
        if (isGenericQuery && !hasExplicitCity) {
          photonUrl.searchParams.set("osm_tag", "amenity:restaurant");
        }
        if (hasLocation && !hasExplicitCity) {
          photonUrl.searchParams.set("lat", String(latitude));
          photonUrl.searchParams.set("lon", String(longitude));
        }
        const photonRes = await fetch(photonUrl.toString(), {
          headers: {
            "User-Agent":
              process.env.NOMINATIM_USER_AGENT ??
              process.env.OFF_USER_AGENT ??
              "VeganTools/0.1 (https://nilsduran.github.io)",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(6_000),
        });
        if (!photonRes.ok) {
          request.log.warn({ status: photonRes.status }, "Photon search refused, trying fallback providers");
        } else {
          photonAnswered = true;
          const photonData = (await photonRes.json()) as {
            features?: Array<{
              properties?: {
                osm_id?: number;
                osm_type?: string;
                name?: string;
                city?: string;
                town?: string;
                village?: string;
                state?: string;
                country?: string;
                street?: string;
                housenumber?: string;
                osm_key?: string;
                osm_value?: string;
              };
              geometry?: {
                coordinates?: [number, number];
              };
            }>;
          };
          const diningValues = new Set([
            "restaurant", "cafe", "fast_food", "bar", "pub", "bistro", "ice_cream",
            "bakery", "food_court", "pastry", "coffee_shop", "deli", "vegetarian", "vegan", "yes"
          ]);
          for (const f of photonData.features ?? []) {
            const p = f.properties;
            if (!p?.name || !f.geometry?.coordinates) continue;
            const [lon, lat] = f.geometry.coordinates;
            const isDining = (p.osm_key === "amenity" || p.osm_key === "shop" || p.osm_key === "catering") && diningValues.has(p.osm_value ?? "");
            const isLocality = (p.osm_key === "place" || p.osm_key === "boundary") && ["city", "town", "village", "suburb", "municipality", "borough"].includes(p.osm_value ?? "");
            if (!isDining && !isLocality) continue;
            if (isLocality ? !keepLocality(p.name, lat, lon, PHOTON_IMPORTANCE[p.osm_value ?? ""] ?? 0) : !isWithinLocation(lat, lon)) continue;

            const streetAddress = [p.street, p.housenumber].filter(Boolean).join(" ");
            const locality = p.city || p.town || p.village;
            const fullAddress = [streetAddress, locality, p.state, p.country]
              .filter(Boolean)
              .join(", ");

            const localityKind = isLocality ? (p.osm_value ?? "city") : undefined;
            const { tags, isVegan, isVegetarian, cuisine, rating } = isLocality
              ? { tags: [localityKind || "city"], isVegan: undefined, isVegetarian: undefined, cuisine: undefined, rating: undefined }
              : inferTagsAndVegan({
                  name: p.name,
                  osm_key: p.osm_key,
                  osm_value: p.osm_value,
                  latitude: lat,
                  longitude: lon,
                });

            photonResults.push({
              id: `osm-${p.osm_type ?? "N"}-${p.osm_id ?? Math.floor(Math.random() * 1e8)}`,
              name: p.name,
              address: isLocality
                ? townWithArea(p.name, p.state, p.country)
                : cleanShortAddress(fullAddress, p.street, p.housenumber, locality),
              latitude: lat,
              longitude: lon,
              mapUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`,
              provider: "openstreetmap" as const,
              cuisine,
              tags,
              isVegan,
              isVegetarian,
              rating,
              placeType: isLocality ? ("city" as const) : ("restaurant" as const),
            });
          }
        }
      } catch (photonErr) {
        request.log.warn({ photonErr }, "Photon search failed, trying fallback providers");
      }

      // If we got results from Photon or curated, return them directly without calling Nominatim.
      // When Photon did not answer, a curated match alone would hide every other restaurant.
      const curatedIsExact = curatedMatches.some((r) => normalizeText(r.name) === normQuery);
      if (
        photonResults.length > 0 ||
        (curatedMatches.length > 0 && (photonAnswered || curatedIsExact || request.query.autocomplete === "true")) ||
        (listedMatches.length > 0 && (photonAnswered || request.query.autocomplete === "true"))
      ) {
        const combined = [...curatedMatches, ...photonResults, ...listedMatches, ...nearbyTowns];
        const deduplicated = deduplicateRestaurants(combined);
        const ranked = rankAndCapRestaurants(
          deduplicated,
          query,
          isGenericQuery,
          geoapifyQuery,
          inferredNear,
        );
        restaurantSearchCache.set(cacheKey, {
          expiresAt: Date.now() + 15 * 60_000,
          results: ranked,
        });
        return ranked;
      }

      // If autocomplete is requested, avoid hitting public Nominatim
      if (request.query.autocomplete === "true") {
        return nearbyTowns.length > 0 ? nearbyTowns : distantCurated;
      }

      // 4. Fallback to OpenStreetMap Nominatim
      const buildNominatimUrl = (withLocation: boolean) => {
        const url = new URL("https://nominatim.openstreetmap.org/search");
        const params: Record<string, string> = {
          format: "jsonv2",
          limit: "30",
          addressdetails: "1",
          extratags: "1",
        };
        if (isGenericQuery && withLocation && hasLocation) {
          params.amenity = "restaurant";
          params.viewbox = `${longitude - 0.08},${latitude + 0.06},${longitude + 0.08},${latitude - 0.06}`;
          params.bounded = "1";
        } else {
          params.q = isGenericQuery ? "restaurant" : query;
          if (withLocation && hasLocation) {
            params.viewbox = `${longitude - 0.25},${latitude + 0.2},${longitude + 0.25},${latitude - 0.2}`;
            params.bounded = "0";
          }
        }
        url.search = new URLSearchParams(params).toString();
        return url.toString();
      };

      try {
        await waitForNominatim();
        let response = await fetch(buildNominatimUrl(hasLocation), {
          headers: {
            "User-Agent":
              process.env.NOMINATIM_USER_AGENT ??
              process.env.OFF_USER_AGENT ??
              "VeganTools/0.1 (https://nilsduran.github.io)",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(8_000),
        });
        if (!response.ok) throw new Error(`OpenStreetMap search failed (${response.status}).`);
        let raw = await response.json() as Array<{
          osm_id: number;
          osm_type: "node" | "way" | "relation";
          name?: string;
          display_name: string;
          lat: string;
          lon: string;
          type?: string;
          category?: string;
          importance?: number;
          address?: NominatimAddress;
          extratags?: Record<string, string>;
        }>;

        // If local search yielded 0 results and we had a location bias, fallback to global search
        if (raw.length === 0 && hasLocation && !request.query.radius) {
          await waitForNominatim();
          response = await fetch(buildNominatimUrl(false), {
            headers: {
              "User-Agent":
                process.env.NOMINATIM_USER_AGENT ??
                process.env.OFF_USER_AGENT ??
                "VeganTools/0.1 (https://nilsduran.github.io)",
              Accept: "application/json",
            },
            signal: AbortSignal.timeout(8_000),
          });
          if (response.ok) {
            raw = await response.json() as typeof raw;
          }
        }

        const diningTypes = new Set([
          "restaurant", "cafe", "fast_food", "bar", "pub", "bistro", "ice_cream",
          "bakery", "food_court", "pastry", "coffee_shop", "deli", "vegetarian", "vegan",
          "biergarten", "tea_house", "creperie", "pizzeria"
        ]);
        const localityTypes = new Set([
          "city", "town", "village", "suburb", "municipality", "borough"
        ]);
        const nominatimCandidates: RestaurantCandidate[] = raw
          .filter((item) => {
            const isDining = diningTypes.has(item.type ?? "") || (item.category === "amenity" && diningTypes.has(item.type ?? ""));
            const isLocality = localityTypes.has(item.type ?? "") || item.category === "place" || item.category === "boundary";
            if (isDining) return isWithinLocation(Number(item.lat), Number(item.lon));
            return (
              isLocality &&
              keepLocality(
                item.name ?? "",
                Number(item.lat),
                Number(item.lon),
                item.importance ?? 0,
              )
            );
          })
          .map((item) => {
            const isLocality = localityTypes.has(item.type ?? "") || item.category === "place" || item.category === "boundary";
            const website = item.extratags?.website ?? item.extratags?.["contact:website"];
            let websiteUrl: string | undefined;
            try {
              const parsed = website ? new URL(website) : undefined;
              if (parsed && ["http:", "https:"].includes(parsed.protocol)) {
                websiteUrl = parsed.toString();
              }
            } catch {
              websiteUrl = undefined;
            }
            const localityKind = isLocality ? (item.type ?? "city") : undefined;
            const { tags, isVegan, isVegetarian, cuisine } = isLocality
              ? { tags: [localityKind || "city"], isVegan: undefined, isVegetarian: undefined, cuisine: undefined }
              : inferTagsAndVegan({
                  name: item.name ?? item.display_name,
                  cuisine: item.extratags?.cuisine,
                  vegan: item.extratags?.["diet:vegan"],
                  vegetarian: item.extratags?.["diet:vegetarian"],
                  type: item.type,
                  latitude: Number(item.lat),
                  longitude: Number(item.lon),
                });

            return {
              id: `${item.osm_type}-${item.osm_id}`,
              name: item.name?.trim() || item.display_name.split(",")[0]?.trim() || query,
              address: isLocality
                ? townWithArea(item.name?.trim() || item.display_name.split(",")[0]?.trim() || query, item.address?.state, item.address?.country)
                : nominatimShortAddress(item.address, item.display_name),
              latitude: Number(item.lat),
              longitude: Number(item.lon),
              websiteUrl,
              mapUrl: `https://www.openstreetmap.org/${item.osm_type}/${item.osm_id}`,
              provider: "openstreetmap" as const,
              openingHours: item.extratags?.opening_hours,
              isOpenNow: evaluateOpeningHours(item.extratags?.opening_hours),
              cuisine,
              tags,
              isVegan,
              isVegetarian,
              placeType: isLocality ? ("city" as const) : ("restaurant" as const),
            };
          });

        const matches = [...curatedMatches, ...nominatimCandidates, ...listedMatches, ...nearbyTowns];
        const finalResults = deduplicateRestaurants(matches.length > 0 ? matches : distantCurated);
        const rankedResults = rankAndCapRestaurants(
          finalResults,
          query,
          isGenericQuery,
          geoapifyQuery,
          inferredNear,
        );

        restaurantSearchCache.set(cacheKey, {
          expiresAt: Date.now() + 15 * 60_000,
          results: rankedResults,
        });
        return rankedResults;
      } catch (error) {
        request.log.warn({ error }, "Restaurant search failed");
        const known = [...curatedMatches, ...listedMatches, ...nearbyTowns];
        if (known.length > 0 || distantCurated.length > 0) {
          const fallback = deduplicateRestaurants(known.length > 0 ? known : distantCurated);
          return rankAndCapRestaurants(
            fallback,
            query,
            isGenericQuery,
            geoapifyQuery,
            inferredNear,
          );
        }
        return reply.code(503).send({
          code: "RESTAURANT_SEARCH_UNAVAILABLE",
          message: "Restaurant search is temporarily unavailable. You can still upload a menu.",
        });
      }
    },
  );

  /** What the providers say about a place, without people's corrections. */
  async function lookupRestaurant(
    cleanId: string,
    edits: EditSnapshot,
    log: FastifyBaseLogger,
  ): Promise<RestaurantCandidate | undefined> {
    const added = edits.added().find((restaurant) => restaurant.id === cleanId);
    if (added) return added;

    // 1. Check curated restaurants first
    const curated = SEARCHABLE_RESTAURANTS.find(
      (r) =>
        r.id === cleanId ||
        r.name.toLowerCase() === cleanId.toLowerCase(),
    );
    if (curated) {
      return curated;
    }

    const listed = placesIndex.get(cleanId);
    if (listed) return listed;

    // 2. OpenStreetMap lookup (node-1234, way-1234, relation-1234, N1234, etc.)
    const osmMatch = cleanId.match(/^(node|way|relation)-(\d+)$/i) || cleanId.match(/^([nwr])(\d+)$/i);
    if (osmMatch) {
      const typeChar = (osmMatch[1]![0] || "n").toUpperCase();
      const osmNum = osmMatch[2]!;
      const osmLookupId = `${typeChar}${osmNum}`;

      try {
        const lookupUrl = new URL("https://nominatim.openstreetmap.org/lookup");
        lookupUrl.searchParams.set("osm_ids", osmLookupId);
        lookupUrl.searchParams.set("format", "jsonv2");
        lookupUrl.searchParams.set("extratags", "1");
        lookupUrl.searchParams.set("addressdetails", "1");

        const res = await fetch(lookupUrl.toString(), {
          headers: {
            "User-Agent":
              process.env.NOMINATIM_USER_AGENT ??
              process.env.OFF_USER_AGENT ??
              "VeganTools/0.1 (+https://vegantools.org)",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(6_000),
        });

        if (res.ok) {
          const items = (await res.json()) as Array<{
            osm_type: string;
            osm_id: number;
            name?: string;
            display_name: string;
            lat: string;
            lon: string;
            category?: string;
            type?: string;
            address?: NominatimAddress;
            extratags?: Record<string, string>;
          }>;

          if (items.length > 0) {
            const item = items[0]!;
            const website = item.extratags?.website ?? item.extratags?.["contact:website"];
            let websiteUrl: string | undefined;
            try {
              const parsed = website ? new URL(website) : undefined;
              if (parsed && ["http:", "https:"].includes(parsed.protocol)) {
                websiteUrl = parsed.toString();
              }
            } catch {
              websiteUrl = undefined;
            }
            const { tags, isVegan, isVegetarian, cuisine } = inferTagsAndVegan({
              name: item.name ?? item.display_name,
              cuisine: item.extratags?.cuisine,
              vegan: item.extratags?.["diet:vegan"],
              vegetarian: item.extratags?.["diet:vegetarian"],
              type: item.type,
              latitude: Number(item.lat),
              longitude: Number(item.lon),
            });

            const candidate: RestaurantCandidate = {
              id: `${item.osm_type}-${item.osm_id}`,
              name: item.name?.trim() || item.display_name.split(",")[0]?.trim() || cleanId,
              address: nominatimShortAddress(item.address, item.display_name),
              latitude: Number(item.lat),
              longitude: Number(item.lon),
              websiteUrl,
              mapUrl: `https://www.openstreetmap.org/${item.osm_type}/${item.osm_id}`,
              provider: "openstreetmap",
              openingHours: item.extratags?.opening_hours,
              isOpenNow: evaluateOpeningHours(item.extratags?.opening_hours),
              cuisine,
              tags,
              isVegan,
              isVegetarian,
              placeType: "restaurant",
            };
            return candidate;
          }
        }
      } catch (err) {
        log.warn({ err }, "Nominatim lookup failed for restaurant id");
      }
    }

    // 3. Geoapify place details (geoapify-...)
    if (cleanId.startsWith("geoapify-")) {
      const geoapifyKey = process.env.GEOAPIFY_API_KEY?.trim();
      const placeId = cleanId.replace(/^geoapify-/, "");
      if (geoapifyKey) {
        try {
          const url = new URL("https://api.geoapify.com/v2/place-details");
          url.searchParams.set("id", placeId);
          url.searchParams.set("apiKey", geoapifyKey);
          const res = await fetch(url.toString(), {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(4_000),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              features?: Array<{
                properties?: {
                  name?: string;
                  formatted?: string;
                  address_line1?: string;
                  address_line2?: string;
                  street?: string;
                  housenumber?: string;
                  city?: string;
                  lat?: number;
                  lon?: number;
                  categories?: string[];
                  website?: string;
                  opening_hours?: string;
                  contact?: { website?: string; phone?: string };
                  datasource?: { raw?: Record<string, string> };
                };
              }>;
            };
            const feat = data.features?.[0]?.properties;
            if (feat && typeof feat.lat === "number" && typeof feat.lon === "number") {
              const website = feat.website || feat.contact?.website;
              let websiteUrl: string | undefined;
              try {
                if (website) websiteUrl = new URL(website.startsWith("http") ? website : `https://${website}`).toString();
              } catch {}
              const { tags, isVegan, isVegetarian, cuisine } = inferTagsAndVegan({
                name: feat.name || cleanId,
                cuisine: feat.datasource?.raw?.cuisine,
                vegan: feat.datasource?.raw?.["diet:vegan"],
                vegetarian: feat.datasource?.raw?.["diet:vegetarian"],
                latitude: feat.lat,
                longitude: feat.lon,
              });
              const candidate: RestaurantCandidate = {
                id: cleanId,
                name: feat.name || cleanId,
                address: geoapifyVenueAddress(feat),
                latitude: feat.lat,
                longitude: feat.lon,
                websiteUrl,
                mapUrl: `https://www.google.com/maps/search/?api=1&query=${feat.lat},${feat.lon}`,
                provider: "geoapify",
                openingHours: feat.opening_hours,
                isOpenNow: evaluateOpeningHours(feat.opening_hours),
                cuisine,
                tags,
                isVegan,
                isVegetarian,
                placeType: "restaurant",
              };
              return candidate;
            }
          }
        } catch (err) {
          log.warn({ err }, "Geoapify place details failed");
        }
      }
    }

    return undefined;
  }

  // Restaurant by ID lookup endpoint: GET /v1/restaurants/:id
  // A QR code on a table can link to the restaurant's own website: say which known restaurant that is, if one is.
  app.get<{ Querystring: { url?: string } }>("/v1/restaurants/by-website", async (request, reply) => {
    const url = request.query.url?.trim().slice(0, 500) ?? "";
    const id = url ? knownRestaurants.findByWebsite(url) : undefined;
    if (!id) return reply.code(404).send({ code: "NOT_FOUND", message: "No known restaurant has this website." });
    return { id };
  });

  app.get<{ Params: { id: string } }>("/v1/restaurants/:id", async (request, reply) => {
    const { id } = request.params;
    if (!id || !id.trim()) {
      return reply.code(400).send({
        code: "INVALID_RESTAURANT_ID",
        message: "Restaurant ID is required.",
      });
    }

    const cleanId = decodeURIComponent(id.trim());
    const closed = () =>
      reply.code(404).send({
        code: "RESTAURANT_CLOSED",
        message: "This establishment is permanently closed.",
      });

    // Check tombstone status in System of Record
    if (await getVenueStore().isTombstone(cleanId)) return closed();

    const edits = await currentEdits(request);
    const restaurant = await lookupRestaurant(cleanId, edits, request.log);
    if (restaurant) return edits.place(restaurant).closed ? closed() : restaurant;

    return reply.code(404).send({
      code: "RESTAURANT_NOT_FOUND",
      message: "Restaurant could not be found.",
    });
  });

  // Community edit / correction submission endpoint. Only the fields that change are sent.
  app.post<{ Params: { id: string }; Body: unknown }>("/v1/restaurants/:id/edit", { config: { rateLimit: { max: 50, timeWindow: "1 hour" } } }, async (request, reply) => {
    const user = await authenticateRequest(request, verifyToken);
    if (!user) {
      return reply.code(401).send({
        code: "AUTH_REQUIRED",
        message: "Sign in to edit restaurant details.",
      });
    }

    const parsed = restaurantEditRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      const badWebsite = parsed.error.issues.some((issue) => issue.path[0] === "websiteUrl");
      return reply.code(400).send({
        code: badWebsite ? "INVALID_WEBSITE_URL" : "INVALID_EDIT",
        message: badWebsite ? "The website must be a valid https:// address." : "Some of the details are not valid.",
      });
    }
    const { name, address, websiteUrl, isVegan, isVegetarian, permanentlyClosed, notes } = parsed.data;
    // One way to write them, or the page could not say whether it is open. Empty removes them.
    const openingHours = parsed.data.openingHours && normalizeOpeningHours(parsed.data.openingHours);
    if (parsed.data.openingHours && !openingHours) {
      return reply.code(400).send({
        code: "INVALID_OPENING_HOURS",
        message: "We do not understand these opening hours. Write them like this: Mon-Fri 13:00-16:00, 20:00-23:00; Sat 13:00-17:00; Sun closed",
      });
    }

    const id = request.params.id.trim();
    const place = knownRestaurants.get(id) ?? (await lookupRestaurant(id, await currentEdits(request), request.log));
    if (!place) {
      return reply.code(404).send({
        code: "RESTAURANT_NOT_FOUND",
        message: "We could not check this restaurant, so your change was not saved. Please try again later.",
      });
    }

    let diet: PlaceDiet | undefined;
    if (isVegan) diet = "vegan";
    else if (isVegetarian) diet = "vegetarian";
    else if (isVegan === false && isVegetarian === false) diet = "veg_friendly";
    // Whoever reports that a place has closed says nothing about the rest.
    const changes: EditChanges = permanentlyClosed ? { closed: true } : { name, address, websiteUrl, openingHours, diet };
    if (Object.values(changes).every((value) => value === undefined)) {
      return reply.code(400).send({ code: "NOTHING_CHANGED", message: "You have not changed anything." });
    }

    const failure = await saveEdit(request, { place, userId: user.id, changes, note: notes });
    if (failure) return reply.code(failure.status).send({ code: failure.code, message: failure.message });

    const { restaurant, closed } = (await currentEdits(request)).place(place);
    return { success: true, closed, restaurant: withExternalRating(restaurant) };
  });

  // Restaurant resolve endpoint
  app.post<{ Body: unknown }>("/v1/restaurants/resolve", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    const parsed = restaurantCandidateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        code: "INVALID_RESTAURANT",
        message: "The selected restaurant is invalid.",
      });
    }
    const candidate = parsed.data;
    if (
      (candidate.provider === "curated" || candidate.id.startsWith("curated-")) &&
      candidate.websiteUrl &&
      isPlausibleOfficialWebsite(candidate.websiteUrl)
    ) {
      return candidate;
    }
    if (candidate.websiteUrl && isPlausibleOfficialWebsite(candidate.websiteUrl)) {
      return candidate;
    }

    const geoapifyKey = process.env.GEOAPIFY_API_KEY?.trim();
    if (candidate.provider === "geoapify" && geoapifyKey) {
      const placeId = candidate.id.replace(/^geoapify-/, "");
      try {
        const url = new URL("https://api.geoapify.com/v2/place-details");
        url.searchParams.set("id", placeId);
        url.searchParams.set("apiKey", geoapifyKey);
        const res = await fetch(url.toString(), {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(3_000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            features?: Array<{
              properties?: {
                website?: string;
                contact?: { website?: string; phone?: string };
              };
            }>;
          };
          const site =
            data.features?.[0]?.properties?.website ||
            data.features?.[0]?.properties?.contact?.website;
          if (site) {
            try {
              const parsedUrl = new URL(
                site.startsWith("http") ? site : `https://${site}`,
              );
              if (
                ["http:", "https:"].includes(parsedUrl.protocol) &&
                isPlausibleOfficialWebsite(parsedUrl.toString())
              ) {
                return { ...candidate, websiteUrl: parsedUrl.toString() };
              }
            } catch {
              // ignore invalid url
            }
          }
        }
      } catch (err) {
        request.log.warn({ err }, "Geoapify place details lookup failed");
      }
    }

    try {
      const known = knownRestaurants.get(candidate.id);
      const websiteUrl = await restaurantWebsiteFinder.find(
        known ?? candidate,
        candidate.websiteUrl,
      );
      if (known && !known.websiteUrl && websiteUrl) knownRestaurants.learn({ ...known, websiteUrl });
      return websiteUrl ? { ...candidate, websiteUrl } : candidate;
    } catch (error) {
      request.log.warn({ error }, "Official website search failed");
      return candidate;
    }
  });

  // Adds a restaurant for everyone. The address must be on the map: a guessed position would send people elsewhere.
  app.post<{ Body: unknown }>("/v1/restaurants/custom", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request, reply) => {
    const user = await authenticateRequest(request, verifyToken);
    if (!user) {
      return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to add a restaurant." });
    }

    const parsed = addRestaurantRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        code: "INVALID_RESTAURANT",
        message: "Enter the restaurant's name and its address.",
      });
    }
    const { name, address } = parsed.data;
    let websiteUrl = parsed.data.websiteUrl;
    if (websiteUrl && !/^https?:\/\//i.test(websiteUrl)) websiteUrl = `https://${websiteUrl}`;
    if (websiteUrl && !isHttpsUrl(websiteUrl)) {
      return reply.code(400).send({ code: "INVALID_WEBSITE_URL", message: "The website must be a valid https:// address." });
    }

    let found: { lat: string; lon: string; display_name: string; address?: NominatimAddress } | undefined;
    try {
      await waitForNominatim();
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.search = new URLSearchParams({ q: address, format: "jsonv2", limit: "1", addressdetails: "1" }).toString();
      const response = await fetch(url.toString(), {
        headers: {
          "User-Agent":
            process.env.NOMINATIM_USER_AGENT ??
            process.env.OFF_USER_AGENT ??
            "VeganTools/0.1 (https://nilsduran.github.io)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) throw new Error(`Nominatim search failed (${response.status}).`);
      [found] = (await response.json()) as [typeof found];
    } catch (error) {
      request.log.warn({ error }, "Nominatim geocoding failed for an added restaurant");
      return reply.code(503).send({
        code: "ADDRESS_SEARCH_UNAVAILABLE",
        message: "The address could not be checked, so the restaurant was not added. Please try again later.",
      });
    }
    // Without a street the point would be the middle of the town.
    if (!found?.address?.road && !found?.address?.pedestrian && !found?.address?.square && !found?.address?.footway) {
      return reply.code(422).send({
        code: "ADDRESS_NOT_FOUND",
        message: "This address is not on the map. Check the street, the number and the town.",
      });
    }

    const place = { id: `custom-${randomUUID()}`, name, latitude: Number(found.lat), longitude: Number(found.lon) };
    const existing = [...CURATED_RESTAURANTS, ...(await currentEdits(request)).added()].find((venue) => isSamePlace(venue, place));
    if (existing) {
      if ((await currentEdits(request)).place(existing).closed) {
        return reply.code(409).send({ code: "RESTAURANT_CLOSED", message: "This establishment is permanently closed." });
      }
      return existing;
    }

    const failure = await saveEdit(request, {
      place,
      userId: user.id,
      changes: {
        added: true,
        address: nominatimShortAddress(found.address, found.display_name),
        websiteUrl: websiteUrl || undefined,
      },
    });
    if (failure) return reply.code(failure.status).send({ code: failure.code, message: failure.message });
    const added = (await currentEdits(request)).added().find((restaurant) => restaurant.id === place.id);
    return reply.code(201).send(added);
  });
}
