/**
 * @file menu-priority.ts
 * @description Pure ranking for scripts/preanalyze-menus.ts: which OpenStreetMap places are
 * worth pre-analysing first. No network, so it is unit-tested.
 *
 * Popularity is not in OpenStreetMap. The signals here are proxies and only order the
 * list (nothing is excluded for scoring low): how vegan OSM says the place is, how many
 * editorial lists name it, a manual list, being in Sant Gervasi, and a recent OSM check.
 */

import { brandMenuKey } from "../../apps/api/src/brand-menu.ts";

export interface OsmPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  tags: Record<string, string>;
}

export interface Priorities {
  lists: Record<string, string[]>;
  manual: string[];
  closed: string[];
}

export interface Ranked {
  place: OsmPlace;
  score: number;
  reasons: string[];
  /** Why it is kept out of the batch, if it is. */
  excluded?: "closed";
  inSantGervasi: boolean;
}

/** Lowercase, no accents, letters and digits only: "Pötstot" and "potstot" match. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
}

/** Equal, or one contains the other when the shorter has at least 6 characters ("Gallo Santo" ~ "Gallo Santo Marina"). */
export function namesMatch(left: string, right: string): boolean {
  const a = normalizeName(left);
  const b = normalizeName(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 6 && long.includes(short);
}

/** OSM often holds one place twice (node and building, or two spellings): same name and within 150 m. */
export function isSamePlace(left: OsmPlace, right: OsmPlace): boolean {
  if (!namesMatch(left.name, right.name)) return false;
  const metersPerDegree = 111_000;
  const dLat = (left.latitude - right.latitude) * metersPerDegree;
  const dLon = (left.longitude - right.longitude) * metersPerDegree * Math.cos((left.latitude * Math.PI) / 180);
  return Math.hypot(dLat, dLon) <= 150;
}

/** Keeps the first (best-ranked) of each duplicate group. */
export function dropDuplicates(ranked: Ranked[]): Ranked[] {
  const kept: Ranked[] = [];
  for (const item of ranked) if (!kept.some((other) => isSamePlace(other.place, item.place))) kept.push(item);
  return kept;
}

export function websiteOf(place: OsmPlace): string | undefined {
  const raw = place.tags.website ?? place.tags["contact:website"] ?? place.tags.url;
  if (!raw) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Places of a brand share one menu, unless their website is a page of their own. One without a website waits for the others. */
function shareMenu(left: OsmPlace, right: OsmPlace): boolean {
  const [a, b] = [left, right].map((place) => brandMenuKey({ name: place.name, websiteUrl: websiteOf(place) }));
  if (a && b) return a === b;
  const brand = left.tags["brand:wikidata"];
  return brand !== undefined && brand === right.tags["brand:wikidata"];
}

/** Keeps one place for each menu: the best-ranked one that has a website, or the best-ranked one. */
export function onePerBrand(ranked: Ranked[]): Ranked[] {
  const withWebsite = ranked.filter(({ place }) => websiteOf(place));
  const kept = new Set<Ranked>();
  for (const item of [...withWebsite, ...ranked.filter((other) => !withWebsite.includes(other))]) {
    if (![...kept].some((other) => shareMenu(other.place, item.place))) kept.add(item);
  }
  return ranked.filter((item) => kept.has(item));
}

const SANT_GERVASI_POSTCODES = new Set(["08006", "08017", "08021", "08022"]);

/** Approximate: by postcode or suburb when OSM has it, else by a rough box. It is a priority, not a boundary. */
export function inSantGervasi(place: OsmPlace): boolean {
  const postcode = place.tags["addr:postcode"];
  if (postcode) return SANT_GERVASI_POSTCODES.has(postcode.trim());
  const suburb = `${place.tags["addr:suburb"] ?? ""} ${place.tags["addr:neighbourhood"] ?? ""}`.toLowerCase();
  if (/sant gervasi|sarri[àa]|bonanova|galvany|tres torres/.test(suburb)) return true;
  return place.latitude >= 41.398 && place.latitude <= 41.425 && place.longitude >= 2.1 && place.longitude <= 2.146;
}

/** True when the OSM element says it has stopped (lifecycle prefixes or "off" hours). */
export function looksClosed(place: OsmPlace): boolean {
  const { tags } = place;
  if (tags.opening_hours?.trim().toLowerCase() === "off") return true;
  return Object.keys(tags).some((key) => /^(disused|abandoned|was):/.test(key));
}

function veganScore(tags: Record<string, string>): { points: number; reason?: string } {
  const vegan = tags["diet:vegan"];
  if (vegan === "only") return { points: 6, reason: "100% vegan a OSM" };
  if (vegan === "yes") return { points: 4, reason: "té opcions veganes (OSM)" };
  if (tags["diet:vegetarian"] === "only") return { points: 2, reason: "100% vegetarià a OSM" };
  if (vegan === "limited") return { points: 1, reason: "opcions veganes limitades (OSM)" };
  return { points: 0 };
}

/** Whole years since OSM's check_date, if it has one. */
function yearsSinceChecked(tags: Record<string, string>, now: Date): number | undefined {
  const raw = tags.check_date ?? tags["check_date:opening_hours"];
  const time = raw ? Date.parse(raw) : Number.NaN;
  return Number.isNaN(time) ? undefined : (now.getTime() - time) / (365.25 * 86_400_000);
}

export function rankPlaces(places: OsmPlace[], priorities: Priorities, now = new Date()): Ranked[] {
  const ranked = places.map((place): Ranked => {
    const reasons: string[] = [];
    let score = 0;

    const vegan = veganScore(place.tags);
    score += vegan.points;
    if (vegan.reason) reasons.push(vegan.reason);

    const lists = Object.entries(priorities.lists)
      .filter(([, names]) => names.some((name) => namesMatch(name, place.name)))
      .map(([list]) => list);
    if (lists.length > 0) {
      score += 2 * lists.length;
      reasons.push(`a ${lists.length} llistes (${lists.join(", ")})`);
    }

    if (priorities.manual.some((name) => namesMatch(name, place.name))) {
      score += 5;
      reasons.push("a la llista manual");
    }

    const santGervasi = inSantGervasi(place);
    if (santGervasi) {
      score += 3;
      reasons.push("Sant Gervasi");
    }

    const years = yearsSinceChecked(place.tags, now);
    if (years !== undefined && years <= 2) {
      score += 1;
      reasons.push("revisat a OSM fa menys de 2 anys");
    }
    if (place.tags.website || place.tags["contact:website"]) score += 1;
    else reasons.push("sense web a OSM");

    let excluded: Ranked["excluded"];
    if (looksClosed(place) || priorities.closed.some((name) => namesMatch(name, place.name))) excluded = "closed";

    return { place, score, reasons, excluded, inSantGervasi: santGervasi };
  });

  return ranked.sort((a, b) => b.score - a.score || a.place.name.localeCompare(b.place.name));
}
