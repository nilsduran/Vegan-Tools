/**
 * @file preanalyze-menus.ts
 * @description Chooses which Barcelona restaurants to pre-analyse and, with --run, sends them
 * through the API's normal menu discovery so the first visitor finds the menu in the cache.
 *
 * Candidates come from OpenStreetMap (vegan places, plus any place named in
 * eval/menu-priorities.json). Closed places are left out, and the places of a brand that share
 * a menu count as one (apps/api/src/brand-menu.ts). Popularity is not in OSM:
 * the order uses the lists in eval/menu-priorities.json as a proxy (see support/menu-priority.ts).
 *
 * Dry run by default: it only prints the ranked list. --run spends Gemini quota and, if the
 * API has Supabase, writes to the shared menu cache, so point API_URL where you mean to.
 *
 *   npx tsx scripts/preanalyze-menus.ts                     # ranked list, nothing spent
 *   npx tsx scripts/preanalyze-menus.ts --check-sites       # also drop dead websites
 *   API_URL=http://localhost:3002 npx tsx scripts/preanalyze-menus.ts --run --limit 20
 *
 * --city Chicago takes the restaurants and cafés of any city that have a website in OpenStreetMap, vegan
 * or not, those with vegan options first. --failed-cache file.json remembers what could not be read, to go on
 * with others next time.
 *
 * --only ids.json takes only those places.
 *
 * Flags: --limit N (default 100) · --new N (stop after reading N menus that were not saved yet) · --at-once N (default 1) · --run · --check-sites · --out file.json
 *        · --osm-cache file.json (save/reuse the OpenStreetMap answer)
 *        · --check-open [--open-cache file.json] (Gemini + Google Search: drop places with a sourced
 *          "closed"; spends one grounded search per place, so cache it)
 */

import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";
import { SEARCH_MODELS } from "../apps/api/src/gemini-models.ts";
import { createOpenChecker, QuotaExhaustedError, type OpenCheck } from "./support/open-check.ts";
import { dropDuplicates, looksClosed, onePerBrand, rankPlaces, websiteOf, type OsmPlace, type Priorities, type Ranked } from "./support/menu-priority.ts";

// .env of this checkout or, in a worktree, of the main one (the same way probe-gemini.ts does).
const root = resolve(import.meta.dirname, "..");
config({ path: resolve(root, ".env"), quiet: true });
config({ path: resolve(root, execSync("git rev-parse --git-common-dir", { cwd: root }).toString().trim(), "..", ".env"), quiet: true });

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

const API = process.env.API_URL ?? "http://localhost:3001";
const LIMIT = Number(option("limit") ?? 100);
const NEW = Number(option("new") ?? Infinity);
const USER_AGENT = process.env.NOMINATIM_USER_AGENT ?? "VeganTools-preanalysis/0.1 (https://nilsduran.github.io)";
const priorities = JSON.parse(readFileSync(resolve(import.meta.dirname, "../eval/menu-priorities.json"), "utf8")) as Priorities;

/** "Pötstot" → "P.tstot": a regex that finds the name whatever accents OSM used. */
function nameRegex(name: string): string {
  return name.replace(/[^\x20-\x7e]/g, ".").replace(/[.*+?^${}()|[\]\\]/g, (char) => (char === "." ? "." : `\\${char}`));
}

const CITY = option("city");
/** London is a region in OpenStreetMap, and a small city in the middle of it has nearly the same name. */
const CITY_AREAS: Record<string, string> = { London: '["name"="Greater London"]["admin_level"="5"]' };

function cityQuery(city: string): string {
  const area = CITY_AREAS[city] ?? `["name"="${city.replace(/["\\]/g, "")}"]["admin_level"~"^[678]$"]`;
  return `[out:json][timeout:120];area["boundary"="administrative"]${area}->.city;(
nwr["amenity"~"^(restaurant|cafe|fast_food)$"]["name"]["website"](area.city);
nwr["amenity"~"^(restaurant|cafe|fast_food)$"]["name"]["contact:website"](area.city);
);out center tags;`;
}

async function fetchOsmPlaces(): Promise<OsmPlace[]> {
  const foodAmenity = "restaurant|cafe|fast_food|bar|pub|ice_cream|food_court|bistro";
  const named = [...new Set([...Object.values(priorities.lists).flat(), ...priorities.manual])].map(nameRegex).join("|");
  const query = CITY ? cityQuery(CITY) : `[out:json][timeout:120];area["name"="Barcelona"]["boundary"="administrative"]["admin_level"="8"]->.bcn;(
nwr["amenity"~"^(${foodAmenity})$"]["diet:vegan"~"^(only|yes)$"](area.bcn);
nwr["amenity"~"^(${foodAmenity})$"]["diet:vegetarian"="only"](area.bcn);
nwr["shop"~"^(bakery|pastry)$"]["diet:vegan"~"^(only|yes)$"](area.bcn);
nwr["amenity"~"^(${foodAmenity})$"]["name"~"^(${named})$",i](area.bcn);
);out center tags;`;

  for (const endpoint of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(130_000),
      });
      if (!response.ok) continue;
      const data = (await response.json()) as {
        elements?: Array<{ type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }>;
      };
      const places: OsmPlace[] = [];
      for (const element of data.elements ?? []) {
        const latitude = element.lat ?? element.center?.lat;
        const longitude = element.lon ?? element.center?.lon;
        if (!element.tags?.name || typeof latitude !== "number" || typeof longitude !== "number") continue;
        places.push({ id: `${element.type}-${element.id}`, name: element.tags.name, latitude, longitude, tags: element.tags });
      }
      return places;
    } catch {
      // try the next endpoint
    }
  }
  throw new Error("Overpass did not answer. Try again in a minute.");
}

/**
 * Same shape the web sends, with one deliberate difference. The analyser forces EVERY dish to
 * "vegan" (or "vegetarian") when these flags are set, so they go only on places OSM says are
 * 100% that: "diet:vegan=yes" and "diet:vegetarian=yes" mean "has options", not "all of it".
 */
function toCandidate(place: OsmPlace) {
  const { tags } = place;
  const address = [[tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(" "), tags["addr:city"] ?? CITY ?? "Barcelona", tags["addr:postcode"]]
    .filter(Boolean)
    .join(", ");
  const isVegan = tags["diet:vegan"] === "only" || (tags.cuisine ?? "").includes("vegan");
  return {
    id: place.id,
    name: place.name,
    address,
    latitude: place.latitude,
    longitude: place.longitude,
    websiteUrl: websiteOf(place),
    mapUrl: `https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`,
    provider: "openstreetmap" as const,
    cuisine: tags.cuisine,
    openingHours: tags.opening_hours,
    isVegan: isVegan || undefined,
    isVegetarian: isVegan || tags["diet:vegetarian"] === "only" || undefined,
  };
}

/** A website that answers (even with a bot block) counts as alive; DNS errors, 404s and timeouts do not. */
async function websiteAlive(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(8_000) });
    return response.status < 400 || response.status === 403 || response.status === 429;
  } catch {
    return false;
  }
}

async function inParallel<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await work(items[next++]!);
  }));
}

async function post(path: string, body: unknown) {
  const response = await fetch(`${API}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: response.ok, status: response.status, data: (await response.json().catch(() => ({}))) as Record<string, any> };
}

/** "cached", "analysed:<dishes>" or "failed:<reason>". Discovery caches the menu itself when it succeeds. */
async function analyse(place: OsmPlace): Promise<string> {
  // The server shares a menu only for the restaurants it knows, and it knows them once it has looked them up.
  let lookup = await fetch(`${API}/v1/restaurants/${place.id}`);
  if (!lookup.ok) {
    // OpenStreetMap's server is often busy for a moment.
    await new Promise((done) => setTimeout(done, 8_000));
    lookup = await fetch(`${API}/v1/restaurants/${place.id}`);
  }
  if (!lookup.ok) return `failed:${lookup.status} not known to the server`;
  const created = await post("/v1/menus/discover", { restaurant: toCandidate(place) });
  if (!created.ok) return `failed:${created.status} ${created.data.message ?? ""}`;
  if (created.status === 200) return "cached";
  let draft = created.data;
  for (let poll = 0; draft.status === "processing" && poll < 120; poll += 1) {
    await new Promise((done) => setTimeout(done, 3000));
    draft = (await (await fetch(`${API}/v1/menus/analyses/${draft.id}?token=${encodeURIComponent(draft.editToken)}`)).json()) as Record<string, any>;
  }
  if (draft.status === "failed" || draft.error) return `failed:${String(draft.error ?? draft.status).slice(0, 90)}`;
  const dishes = (draft.sections ?? []).reduce((total: number, section: { items?: unknown[] }) => total + (section.items?.length ?? 0), 0);
  return dishes > 0 ? `analysed:${dishes}` : "failed:no dishes";
}

function line(rank: number, item: Ranked) {
  const site = websiteOf(item.place) ? "web" : "sense web";
  return `${String(rank).padStart(3)}  ${String(item.score).padStart(2)}  ${item.place.name.slice(0, 32).padEnd(32)} ${site.padEnd(9)} ${item.reasons.join("; ")}`;
}

// --osm-cache <file>: reuse a saved answer instead of asking Overpass again (it throttles repeated queries).
const osmCache = option("osm-cache");
let places: OsmPlace[];
if (osmCache && existsSync(osmCache)) {
  const types: Record<string, string> = { N: "node", W: "way", R: "relation" };
  places = (JSON.parse(readFileSync(osmCache, "utf8")) as OsmPlace[]).map((place) => ({
    ...place,
    // Answers saved before 27 December 2026 have the id of the search, which the server cannot look up.
    id: place.id.replace(/^osm-([NWR])-/, (_, type: string) => `${types[type]}-`),
  }));
  console.log(`OpenStreetMap: ${places.length} llocs de ${osmCache}`);
} else {
  console.log(`Consultant OpenStreetMap (${CITY ?? "Barcelona"})…`);
  places = await fetchOsmPlaces();
  if (osmCache) writeFileSync(osmCache, JSON.stringify(places));
}
const failedCache = option("failed-cache");
const failed: Record<string, string> = failedCache && existsSync(failedCache) ? JSON.parse(readFileSync(failedCache, "utf8")) : {};
places = places.filter((place) => !failed[place.id] && !(CITY && looksClosed(place)));
const only = option("only");
if (only) {
  const ids = new Set(JSON.parse(readFileSync(only, "utf8")) as string[]);
  places = places.filter((place) => ids.has(place.id));
}
// A big city has thousands: comparing each with all the others would take too long.
const ranked = rankPlaces(places, priorities).slice(0, 2_500);

const unique = dropDuplicates(ranked);

const closed = unique.filter((item) => item.excluded === "closed");
const open = unique.filter((item) => !item.excluded);
let candidates = onePerBrand(open);
const sharing = open.length - candidates.length;

if (flag("check-sites")) {
  console.log(`Comprovant ${candidates.filter((item) => websiteOf(item.place)).length} webs…`);
  const dead = new Set<string>();
  await inParallel(candidates.filter((item) => websiteOf(item.place)), 8, async (item) => {
    if (!(await websiteAlive(websiteOf(item.place)!))) dead.add(item.place.id);
  });
  for (const item of candidates) if (dead.has(item.place.id)) item.reasons.push("web que no respon (possible tancat)");
  console.log(`Webs que no responen: ${dead.size}${dead.size > 0 ? ` (${candidates.filter((item) => dead.has(item.place.id)).map((item) => item.place.name).join(", ")})` : ""}`);
  // A dead website alone is not proof it closed: it is flagged and sinks, not removed.
  candidates = [...candidates.filter((item) => !dead.has(item.place.id)), ...candidates.filter((item) => dead.has(item.place.id))];
}

// --check-open: a second opinion from Gemini + Google Search on whether each place still operates.
// Walks the ranking from the top, drops the ones with a sourced "closed", and stops once the batch is full.
let batch: Ranked[];
const closedByGemini: Array<{ name: string; evidence: string; sources: string[] }> = [];
if (flag("check-open")) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("--check-open needs GEMINI_API_KEY (in .env).");
  const check = createOpenChecker(apiKey, SEARCH_MODELS);
  const cacheFile = option("open-cache");
  const known: Record<string, OpenCheck> = cacheFile && existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
  const today = new Date().toISOString().slice(0, 10);
  const maxChecks = LIMIT + 20;
  let asked = 0;
  let quotaHit = false;
  batch = [];
  for (const item of candidates) {
    if (batch.length >= LIMIT) break;
    let result = known[item.place.id];
    if (!result && !quotaHit && asked < maxChecks) {
      asked += 1;
      try {
        result = await check(item.place.name, toCandidate(item.place).address, today);
        known[item.place.id] = result;
        if (cacheFile) writeFileSync(cacheFile, JSON.stringify(known, null, 2));
      } catch (error) {
        if (error instanceof QuotaExhaustedError) {
          quotaHit = true;
          console.log(`\nGemini sense quota (429): la resta queda sense comprovar.`);
        } else {
          console.log(`  ${item.place.name}: la comprovació ha fallat (${(error as Error).message.slice(0, 80)}), es manté.`);
        }
      }
      await new Promise((done) => setTimeout(done, 1000));
    }
    if (result?.status === "closed") {
      closedByGemini.push({ name: item.place.name, evidence: result.evidence, sources: result.sources });
      continue;
    }
    item.reasons.push(result?.status === "open" ? "obert segons Gemini" : "obert/tancat sense comprovar");
    batch.push(item);
  }
} else {
  batch = candidates.slice(0, LIMIT);
}
console.log(`\n${unique.length} llocs únics a OSM · ${candidates.length} candidats · ${closed.length} tancats exclosos · ${sharing} que comparteixen la carta de la marca\n`);
console.log(" #  pts  nom                              web       per què");
batch.forEach((item, index) => console.log(line(index + 1, item)));
console.log(`\nSant Gervasi al lot: ${batch.filter((item) => item.inSantGervasi).length} · sense web a OSM: ${batch.filter((item) => !websiteOf(item.place)).length}`);
if (closed.length > 0) console.log(`Tancats exclosos: ${closed.map((item) => item.place.name).join(", ")}`);
for (const item of closedByGemini) console.log(`Tancat segons Gemini: ${item.name} — ${item.evidence} (${item.sources.slice(0, 2).join(", ")})`);

const outFile = option("out");
if (outFile) {
  writeFileSync(outFile, JSON.stringify(batch.map((item) => ({ ...item.place, score: item.score, reasons: item.reasons })), null, 2));
  console.log(`\nLlista desada a ${outFile}`);
}

if (!flag("run")) {
  console.log("\nDry run: no s'ha analitzat res. Afegeix --run per analitzar aquest lot.");
  process.exit(0);
}

console.log(`\nAnalitzant ${batch.length} cartes amb ${API} (una cada 5 s: el límit és de 15 peticions per minut)…\n`);
const tally = { cached: 0, analysed: 0, failed: 0 };
await inParallel([...batch.entries()], Number(option("at-once") ?? 1), async ([index, item]) => {
  if (tally.analysed >= NEW) return;
  const started = Date.now();
  const outcome = await analyse(item.place).catch((error: Error) => `failed:${error.message}`);
  // Only what is wrong with the website: a busy server or a spent plan is worth another try.
  if (failedCache && /not a restaurant menu|no readable menu|no dishes|no longer exists|valid website|does not let us|social profile|not be reached|not be opened/i.test(outcome)) {
    failed[item.place.id] = `${item.place.name}: ${outcome}`;
    writeFileSync(failedCache, JSON.stringify(failed, null, 1));
  }
  tally[outcome.startsWith("cached") ? "cached" : outcome.startsWith("analysed") ? "analysed" : "failed"] += 1;
  console.log(`${String(index + 1).padStart(3)}/${batch.length} ${outcome.slice(0, 60).padEnd(60)} ${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s  ${item.place.name}`);
  await new Promise((done) => setTimeout(done, 5000));
});
console.log(`\nJa a la memòria cau: ${tally.cached} · analitzades: ${tally.analysed} · fallides: ${tally.failed}.`);
