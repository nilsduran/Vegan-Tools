/**
 * @file places-index.ts
 * @description Places to eat from Overture Maps (data/places.tsv.gz, see data/README.md), searched by
 * name. Geoapify and OpenStreetMap miss many restaurants, or only find them by their exact spelling.
 * Nothing here says that a place is vegan.
 */

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { RestaurantCandidate } from "@vegan-tools/domain";
import { isPermanentlyClosedVenue, shortAddress } from "@vegan-tools/domain";
import { isPlausibleOfficialWebsite } from "./restaurant-website-finder.js";
import { coreName, searchText } from "./search-text.js";

interface Place {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  street: string;
  town: string;
  website: string;
  /** Search forms of the name and the address, computed once. */
  words: string;
  compact: string;
  core: string;
  addressWords: string;
}

const ID_PREFIX = "overture-";
/** How many places a search of the list returns at most. */
export const MAX_LISTED = 15;

function parse(line: string): Place | undefined {
  const [id, name, latitude, longitude, street = "", town = "", website = ""] = line.split("\t");
  if (!id || !name || !latitude || !longitude || isPermanentlyClosedVenue({ name })) return undefined;
  const words = searchText(name);
  return {
    id: `${ID_PREFIX}${id}`,
    name,
    latitude: Number(latitude),
    longitude: Number(longitude),
    street,
    town,
    website,
    words: ` ${words}`,
    compact: words.replaceAll(" ", ""),
    core: searchText(coreName(name)).replaceAll(" ", ""),
    addressWords: ` ${searchText(`${street} ${town}`)}`,
  };
}

function toCandidate(place: Place): RestaurantCandidate {
  let websiteUrl: string | undefined;
  try {
    const url = place.website ? new URL(place.website).toString() : "";
    if (url && isPlausibleOfficialWebsite(url)) websiteUrl = url;
  } catch {
    // An address that is not a web address is left out.
  }
  return {
    id: place.id,
    name: place.name,
    address: shortAddress([place.street, place.town].filter(Boolean).join(", ")),
    latitude: place.latitude,
    longitude: place.longitude,
    websiteUrl,
    mapUrl: `https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`,
    provider: "overture",
    tags: ["restaurant"],
    placeType: "restaurant",
  };
}

/** Rough distance in kilometres: only used to order and to drop far places. */
function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const x = (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(x, b.latitude - a.latitude) * 111.32;
}

export class PlacesIndex {
  private places: Place[] | undefined;
  private byId: Map<string, Place> | undefined;

  constructor(private readonly load: () => string) {}

  private all(): Place[] {
    this.places ??= this.load().split("\n").flatMap((line) => parse(line) ?? []);
    return this.places;
  }

  /** Reads the list now, so that the first search does not wait for it. */
  warm(): void {
    this.all();
  }

  get(id: string): RestaurantCandidate | undefined {
    if (!id.startsWith(ID_PREFIX)) return undefined;
    this.byId ??= new Map(this.all().map((place) => [place.id, place]));
    const place = this.byId.get(id);
    return place && toCandidate(place);
  }

  /**
   * Places whose name answers the search, best first. Every word must be the start of a word of the
   * name or of the address ("bella diagonal"), and at least one must be in the name. With `near`, only
   * places within `maxKm` are returned, the closest first among equally good names.
   */
  search(query: string, near?: { latitude: number; longitude: number }, maxKm = 150): RestaurantCandidate[] {
    const typed = searchText(query);
    const words = searchText(coreName(query)).split(" ").filter(Boolean);
    const compact = words.join("");
    if (compact.length < 3) return [];

    const matches: Array<{ place: Place; rank: number; km: number }> = [];
    for (const place of this.all()) {
      let rank: number;
      if (place.words === ` ${typed}`) rank = 0;
      else if (place.core === compact || place.compact === compact) rank = 1;
      else {
        let inName = 0;
        const all = words.every((word) => {
          if (place.words.includes(` ${word}`)) return ++inName > 0;
          return place.addressWords.includes(` ${word}`);
        });
        if (all && inName === words.length) rank = 2;
        else if (all && inName > 0) rank = 3;
        // "bellabestia", "doner kebap" for "DonerKebap".
        else if (compact.length >= 5 && place.compact.includes(compact)) rank = 4;
        else continue;
      }
      const km = near ? distanceKm(near, place) : 0;
      if (km <= maxKm) matches.push({ place, rank, km });
    }
    return matches
      .sort((a, b) => a.rank - b.rank || a.km - b.km)
      .slice(0, MAX_LISTED)
      .map(({ place }) => toCandidate(place));
  }
}

let bundled: PlacesIndex | undefined;

/** The list that ships with the API, read on the first search. */
export function bundledPlacesIndex(): PlacesIndex {
  bundled ??= new PlacesIndex(() =>
    gunzipSync(readFileSync(new URL("../data/places.tsv.gz", import.meta.url))).toString("utf8"),
  );
  return bundled;
}
