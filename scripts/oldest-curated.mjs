/**
 * @file oldest-curated.mjs
 * @description Lists the curated venues that have gone longest without a check (`npm run curated:oldest`, ten by
 * default; `npm run curated:oldest -- 25` for more). Check them with the local-curat skill, then set `lastChecked`.
 */

import { readdir, readFile } from "node:fs/promises";
import { basename } from "node:path";

const featuredDir = new URL("../packages/domain/src/data/featured/", import.meta.url);
const venues = [];
for (const file of (await readdir(featuredDir)).filter((f) => f.endsWith(".json")).sort()) {
  for (const venue of JSON.parse(await readFile(new URL(file, featuredDir), "utf8"))) {
    venues.push({ lastChecked: venue.lastChecked, city: basename(file, ".json"), name: venue.name, website: venue.websiteUrl ?? "" });
  }
}

const count = Number(process.argv[2]) || 10;
console.table(venues.sort((a, b) => a.lastChecked.localeCompare(b.lastChecked)).slice(0, count));
