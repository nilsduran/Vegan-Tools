/**
 * @file featured-restaurants.ts
 * @description Bundled static datasets of 100% verified vegan restaurants across cities (Barcelona, Girona, London, Berlin, etc.).
 * Provides instant offline and low-latency access to verified vegan venues.
 */

import type { ExternalRating, RestaurantCandidate } from "./schemas.js";
import curatedRatings from "./data/external-ratings/curated.json" with { type: "json" };
import barcelonaData from "./data/featured/barcelona.json" with { type: "json" };
import gironaData from "./data/featured/girona.json" with { type: "json" };
import tarragonaData from "./data/featured/tarragona.json" with { type: "json" };
import vicData from "./data/featured/vic.json" with { type: "json" };
import manresaData from "./data/featured/manresa.json" with { type: "json" };
import vallesOccidentalData from "./data/featured/valles-occidental.json" with { type: "json" };
import vallesOrientalData from "./data/featured/valles-oriental.json" with { type: "json" };
import solsonesData from "./data/featured/solsones.json" with { type: "json" };
import baixLlobregatData from "./data/featured/baix-llobregat.json" with { type: "json" };
import maresmeData from "./data/featured/maresme.json" with { type: "json" };
import garrotxaData from "./data/featured/garrotxa.json" with { type: "json" };
import baixEmpordaData from "./data/featured/baix-emporda.json" with { type: "json" };
import altPenedesData from "./data/featured/alt-penedes.json" with { type: "json" };
import londonData from "./data/featured/london.json" with { type: "json" };
import berlinData from "./data/featured/berlin.json" with { type: "json" };
import parisData from "./data/featured/paris.json" with { type: "json" };
import newYorkData from "./data/featured/newyork.json" with { type: "json" };
import losAngelesData from "./data/featured/losangeles.json" with { type: "json" };
import tokyoData from "./data/featured/tokyo.json" with { type: "json" };
import torontoData from "./data/featured/toronto.json" with { type: "json" };
import beijingData from "./data/featured/beijing.json" with { type: "json" };
import copenhagenData from "./data/featured/copenhagen.json" with { type: "json" };
import barcelonaCatalogueData from "./data/catalogue/barcelona.json" with { type: "json" };

/** External ratings of the curated venues, by id: written by scripts/build-curated-ratings.mjs. */
const CURATED_RATINGS = curatedRatings as Record<string, ExternalRating>;

/** Curated venues, with any external rating attached (see external-ratings.ts). */
function curated(data: unknown): RestaurantCandidate[] {
  return (data as RestaurantCandidate[]).map((venue) => {
    const externalRating = CURATED_RATINGS[venue.id];
    return externalRating ? { ...venue, rating: externalRating.rating, externalRating } : venue;
  });
}

export const FEATURED_RESTAURANTS_BARCELONA = curated(barcelonaData);
export const FEATURED_RESTAURANTS_GIRONA = curated(gironaData);
export const FEATURED_RESTAURANTS_TARRAGONA = curated(tarragonaData);
export const FEATURED_RESTAURANTS_VIC = curated(vicData);
export const FEATURED_RESTAURANTS_MANRESA = curated(manresaData);
export const FEATURED_RESTAURANTS_VALLES_OCCIDENTAL = curated(vallesOccidentalData);
export const FEATURED_RESTAURANTS_VALLES_ORIENTAL = curated(vallesOrientalData);
export const FEATURED_RESTAURANTS_SOLSONES = curated(solsonesData);
export const FEATURED_RESTAURANTS_BAIX_LLOBREGAT = curated(baixLlobregatData);
export const FEATURED_RESTAURANTS_MARESME = curated(maresmeData);
export const FEATURED_RESTAURANTS_GARROTXA = curated(garrotxaData);
export const FEATURED_RESTAURANTS_BAIX_EMPORDA = curated(baixEmpordaData);
export const FEATURED_RESTAURANTS_ALT_PENEDES = curated(altPenedesData);
export const FEATURED_RESTAURANTS_LONDON = curated(londonData);
export const FEATURED_RESTAURANTS_BERLIN = curated(berlinData);
export const FEATURED_RESTAURANTS_PARIS = curated(parisData);
export const FEATURED_RESTAURANTS_NEWYORK = curated(newYorkData);
export const FEATURED_RESTAURANTS_LOSANGELES = curated(losAngelesData);
export const FEATURED_RESTAURANTS_TOKYO = curated(tokyoData);
export const FEATURED_RESTAURANTS_TORONTO = curated(torontoData);
export const FEATURED_RESTAURANTS_BEIJING = curated(beijingData);
export const FEATURED_RESTAURANTS_COPENHAGEN = curated(copenhagenData);

export const FEATURED_RESTAURANTS: RestaurantCandidate[] = [
  ...FEATURED_RESTAURANTS_BARCELONA,
  ...FEATURED_RESTAURANTS_GIRONA,
  ...FEATURED_RESTAURANTS_TARRAGONA,
  ...FEATURED_RESTAURANTS_VIC,
  ...FEATURED_RESTAURANTS_MANRESA,
  ...FEATURED_RESTAURANTS_VALLES_OCCIDENTAL,
  ...FEATURED_RESTAURANTS_VALLES_ORIENTAL,
  ...FEATURED_RESTAURANTS_SOLSONES,
  ...FEATURED_RESTAURANTS_BAIX_LLOBREGAT,
  ...FEATURED_RESTAURANTS_MARESME,
  ...FEATURED_RESTAURANTS_GARROTXA,
  ...FEATURED_RESTAURANTS_BAIX_EMPORDA,
  ...FEATURED_RESTAURANTS_ALT_PENEDES,
  ...FEATURED_RESTAURANTS_LONDON,
  ...FEATURED_RESTAURANTS_BERLIN,
  ...FEATURED_RESTAURANTS_PARIS,
  ...FEATURED_RESTAURANTS_NEWYORK,
  ...FEATURED_RESTAURANTS_LOSANGELES,
  ...FEATURED_RESTAURANTS_TOKYO,
  ...FEATURED_RESTAURANTS_TORONTO,
  ...FEATURED_RESTAURANTS_BEIJING,
  ...FEATURED_RESTAURANTS_COPENHAGEN,
];

/**
 * Useful places that are not 100 % vegan (vegetarian, or with vegan options): search and filters
 * show them with their own label. Kept apart from FEATURED_RESTAURANTS on purpose: everything there
 * is taken as 100 % vegan, down to every dish of its menu.
 */
export const CATALOGUE_RESTAURANTS = barcelonaCatalogueData as RestaurantCandidate[];

export interface FeaturedCityHub {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  restaurants: RestaurantCandidate[];
}

export const FEATURED_CITY_HUBS: FeaturedCityHub[] = [
  {
    id: "barcelona",
    name: "Barcelona",
    latitude: 41.3879,
    longitude: 2.1699,
    restaurants: FEATURED_RESTAURANTS_BARCELONA,
  },
  {
    id: "girona",
    name: "Girona",
    latitude: 41.9794,
    longitude: 2.8214,
    restaurants: FEATURED_RESTAURANTS_GIRONA,
  },
  {
    id: "tarragona",
    name: "Tarragona",
    latitude: 41.1189,
    longitude: 1.2445,
    restaurants: FEATURED_RESTAURANTS_TARRAGONA,
  },
  {
    id: "vic",
    name: "Vic",
    latitude: 41.9304,
    longitude: 2.2547,
    restaurants: FEATURED_RESTAURANTS_VIC,
  },
  {
    id: "manresa",
    name: "Manresa",
    latitude: 41.7282,
    longitude: 1.8268,
    restaurants: FEATURED_RESTAURANTS_MANRESA,
  },
  {
    id: "valles-occidental",
    name: "Vallès Occidental",
    latitude: 41.55349,
    longitude: 2.02572,
    restaurants: FEATURED_RESTAURANTS_VALLES_OCCIDENTAL,
  },
  {
    id: "valles-oriental",
    name: "Vallès Oriental",
    latitude: 41.61038,
    longitude: 2.28593,
    restaurants: FEATURED_RESTAURANTS_VALLES_ORIENTAL,
  },
  {
    id: "solsones",
    name: "Solsonès",
    latitude: 42.02664,
    longitude: 1.46189,
    restaurants: FEATURED_RESTAURANTS_SOLSONES,
  },
  {
    id: "baix-llobregat",
    name: "Baix Llobregat",
    latitude: 41.28235,
    longitude: 1.97365,
    restaurants: FEATURED_RESTAURANTS_BAIX_LLOBREGAT,
  },
  {
    id: "maresme",
    name: "Maresme",
    latitude: 41.53725,
    longitude: 2.44401,
    restaurants: FEATURED_RESTAURANTS_MARESME,
  },
  {
    id: "garrotxa",
    name: "La Garrotxa",
    latitude: 42.19934,
    longitude: 2.7005,
    restaurants: FEATURED_RESTAURANTS_GARROTXA,
  },
  {
    id: "baix-emporda",
    name: "Baix Empordà",
    latitude: 41.84644,
    longitude: 3.12834,
    restaurants: FEATURED_RESTAURANTS_BAIX_EMPORDA,
  },
  {
    id: "alt-penedes",
    name: "Alt Penedès",
    latitude: 41.34237,
    longitude: 1.69275,
    restaurants: FEATURED_RESTAURANTS_ALT_PENEDES,
  },
  {
    id: "london",
    name: "London",
    latitude: 51.5074,
    longitude: -0.1278,
    restaurants: FEATURED_RESTAURANTS_LONDON,
  },
  {
    id: "berlin",
    name: "Berlin",
    latitude: 52.5200,
    longitude: 13.4050,
    restaurants: FEATURED_RESTAURANTS_BERLIN,
  },
  {
    id: "paris",
    name: "Paris",
    latitude: 48.8566,
    longitude: 2.3522,
    restaurants: FEATURED_RESTAURANTS_PARIS,
  },
  {
    id: "newyork",
    name: "New York",
    latitude: 40.7128,
    longitude: -74.0060,
    restaurants: FEATURED_RESTAURANTS_NEWYORK,
  },
  {
    id: "losangeles",
    name: "Los Angeles",
    latitude: 34.0522,
    longitude: -118.2437,
    restaurants: FEATURED_RESTAURANTS_LOSANGELES,
  },
  {
    id: "tokyo",
    name: "Tokyo",
    latitude: 35.6762,
    longitude: 139.6503,
    restaurants: FEATURED_RESTAURANTS_TOKYO,
  },
  {
    id: "toronto",
    name: "Toronto",
    latitude: 43.6532,
    longitude: -79.3832,
    restaurants: FEATURED_RESTAURANTS_TORONTO,
  },
  {
    id: "beijing",
    name: "Beijing",
    latitude: 39.9042,
    longitude: 116.4074,
    restaurants: FEATURED_RESTAURANTS_BEIJING,
  },
  {
    id: "copenhagen",
    name: "Copenhagen",
    latitude: 55.6761,
    longitude: 12.5683,
    restaurants: FEATURED_RESTAURANTS_COPENHAGEN,
  },
];

/** Beyond this distance a hub is another region, and its name would be a false location. */
const CITY_HUB_REACH_KM = 120;

/**
 * The closest city hub with curated vegan dining spots, or `undefined` when none is within reach:
 * somebody in Marseille is not in the Baix Empordà.
 */
export function findClosestCityHub(latitude: number, longitude: number): FeaturedCityHub | undefined {
  let closest: FeaturedCityHub | undefined;
  let minDistance = Infinity;

  for (const hub of FEATURED_CITY_HUBS) {
    const dLat = ((hub.latitude - latitude) * Math.PI) / 180;
    const dLng = ((hub.longitude - longitude) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((latitude * Math.PI) / 180) *
        Math.cos((hub.latitude * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const distKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (distKm < minDistance) {
      minDistance = distKm;
      closest = hub;
    }
  }

  return minDistance <= CITY_HUB_REACH_KM ? closest : undefined;
}

