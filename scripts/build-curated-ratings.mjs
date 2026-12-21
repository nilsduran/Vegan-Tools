/**
 * @file build-curated-ratings.mjs
 * @description Writes packages/domain/src/data/external-ratings/curated.json: the external rating of each curated
 * venue, by id. The web app bundles the curated venues but not the large source data, so their ratings are
 * computed here. Run it after changing a source or a curated venue (`npm run ratings:curated`); a domain test
 * fails while the file is out of date.
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { findExternalRating } from "../packages/domain/dist/external-rating-sources.js";

const featuredDir = fileURLToPath(new URL("../packages/domain/src/data/featured/", import.meta.url));
const outputPath = fileURLToPath(new URL("../packages/domain/src/data/external-ratings/curated.json", import.meta.url));

const ratings = {};
for (const file of (await readdir(featuredDir)).filter((f) => f.endsWith(".json")).sort()) {
  for (const venue of JSON.parse(await readFile(featuredDir + file, "utf8"))) {
    const rating = findExternalRating(venue);
    if (rating) ratings[venue.id] = rating;
  }
}
const sorted = Object.fromEntries(Object.entries(ratings).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(outputPath, JSON.stringify(sorted, null, 2) + "\n");
console.log(`${Object.keys(sorted).length} curated venues rated`);
