/**
 * @file closed-venues.ts
 * @description Centralized registry and heuristics for permanently closed venues.
 * Prevents phantom closed restaurants from appearing on the map or in search results.
 */

import type { RestaurantCandidate } from "./schemas.js";
import { venueNamesMatch } from "./external-ratings.js";

/**
 * Normalized names of known permanently closed restaurants that should never appear on the map.
 */
export const KNOWN_CLOSED_VENUE_NAMES: readonly string[] = [
  "chez kessler",
  "chez ressler",
  "santoni",
  "cactuscat bar",
  "cactuscat",
  "cactus cat",
  "roots vegan",
  "la besneta",
  "quinoa bar",
  "quinoa bar vegetal",
  "breathe restaurant",
  "breathe",
  "hank burger",
  "la nyamera",
  "la nyàmera",
  "el taller - espai vega",
  "el taller espai vega",
  "el taller - espai vegà",
  "el taller espai vegà",
  "espai organic",
  "espai orgànic",
  "rasoterra",
  "vegan junkies",
  "vegan junk food bar",
  "la trocateca",
  "mon-chidos",
  "mon chidos",
  "guakame",
  "johnny aldana bar",
];

export const KNOWN_CLOSED_VENUE_IDS: readonly string[] = [
  "breathe-restaurant-paris",
  "par-breathe",
  "hank-burger-paris",
  "par-hank-burger",
  "featured-vic-nyamera",
  "featured-vic-el-taller",
  "featured-manresa-espai-organic",
  "rasoterra-bcn",
  "veganjunkies-bcn",
  "trocateca-bcn",
];

/**
 * Closed venues whose names are too common to block everywhere ("Tulsi", "Equilibrium"): they only count as
 * closed near where they were. Source: Barcelona Veg Friendly, 2026-12-11.
 */
export const KNOWN_CLOSED_VENUES_NEAR: readonly { name: string; latitude: number; longitude: number }[] = [
  { name: "Wild Food Barcelona", latitude: 41.39791, longitude: 2.163908 },
  { name: "Roots & Rolls", latitude: 41.395297, longitude: 2.171119 },
  { name: "Ruta 42", latitude: 41.35644, longitude: 2.098677 },
  { name: "RasoTerra", latitude: 41.381197, longitude: 2.178133 },
  { name: "Quinoa Bar", latitude: 41.402794, longitude: 2.160053 },
  { name: "Crudi Cakes", latitude: 41.377626, longitude: 2.12276 },
  { name: "Age of Aquarius", latitude: 41.390721, longitude: 2.166073 },
  { name: "Tulsi", latitude: 41.382011, longitude: 2.168789 },
  { name: "Vegan Junk Eixample", latitude: 41.39423, longitude: 2.158396 },
  { name: "Equilibrium", latitude: 41.39734, longitude: 2.169775 },
  { name: "Areca Bakery", latitude: 41.401014, longitude: 2.158784 },
  { name: "Bungnuts", latitude: 41.39993, longitude: 2.154113 },
  { name: "Veggie Garden Restaurant", latitude: 41.382283, longitude: 2.168075 },
  { name: "La Besneta", latitude: 41.403887, longitude: 2.158258 },
];

const CLOSED_NEAR_RADIUS_METERS = 150;

function isKnownClosedNearby(name: string, latitude?: number, longitude?: number): boolean {
  if (typeof latitude !== "number" || typeof longitude !== "number") return false;
  return KNOWN_CLOSED_VENUES_NEAR.some((closed) => {
    const dLat = ((closed.latitude - latitude) * Math.PI) / 180;
    const dLon = ((closed.longitude - longitude) * Math.PI) / 180;
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((latitude * Math.PI) / 180) * Math.cos((closed.latitude * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    const meters = 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    return meters <= CLOSED_NEAR_RADIUS_METERS && venueNamesMatch(name, closed.name);
  });
}

const CLOSED_NAME_REGEX = /\b(?:closed|tancat|tancada|cerrado|cerrada|permanently closed|permanently_closed|definitivament tancat)\b/i;
const CLOSED_BRACKET_REGEX = /[\(\[]\s*(?:closed|tancat|cerrado)\s*[\)\]]/i;

/**
 * Determines whether a restaurant is permanently closed based on its id, name, tags, or operational status.
 */
export function isPermanentlyClosedVenue(
  venue: Partial<RestaurantCandidate> & { permanentlyClosed?: boolean; operational_status?: string },
): boolean {
  if (venue.permanentlyClosed) return true;

  if (venue.id && KNOWN_CLOSED_VENUE_IDS.includes(venue.id)) {
    return true;
  }

  const name = (venue.name || "").toLowerCase().trim();
  if (name) {
    if (CLOSED_NAME_REGEX.test(name) || CLOSED_BRACKET_REGEX.test(name)) {
      return true;
    }

    const normName = name
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    for (const closedName of KNOWN_CLOSED_VENUE_NAMES) {
      const normClosed = closedName
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (normName === normClosed || normName.startsWith(`${normClosed} `) || normName.endsWith(` ${normClosed}`)) {
        return true;
      }
    }

    if (isKnownClosedNearby(venue.name || "", venue.latitude, venue.longitude)) {
      return true;
    }
  }

  const tags = venue.tags || [];
  if (
    tags.includes("closed") ||
    tags.includes("permanently_closed") ||
    tags.includes("disused") ||
    tags.includes("abandoned")
  ) {
    return true;
  }

  if (
    venue.operational_status === "CLOSED_PERMANENTLY" ||
    venue.operational_status === "closed"
  ) {
    return true;
  }

  return false;
}
