// How many real restaurants the search finds by their name. Usage:
//   node scripts/eval-restaurant-search.mjs https://vegan-tools-api.onrender.com
// A place counts as found when one of the first 8 results has its name and is within 200 m of it.
import { readFileSync } from "node:fs";

const api = process.argv[2] ?? "http://localhost:3001";
const set = JSON.parse(readFileSync(new URL("../eval/restaurant-search.json", import.meta.url), "utf8"));
const text = (s) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’`´]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const compact = (s) => text(s).replaceAll(" ", "");
const metres = (a, b, c, d) => Math.hypot((a - c) * 111_320, (b - d) * 83_500);
const VENUE = /^(restaurante|restaurant|bar|cafeteria|cafe|cafè|café)\s+/i;

/** The name as it is, with or without the kind of place, and typed without accents or apostrophes. */
function variants(name) {
  const all = { exact: name, prefixed: VENUE.test(name) ? name.replace(VENUE, "") : `Restaurant ${name}` };
  if (text(name) !== name.toLowerCase()) all.plain = text(name);
  return all;
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const [latitude, longitude] = set.from;

for (const source of ["overture", "geoapify"]) {
  const found = {};
  for (const [name, lat, lon] of set[source]) {
    for (const [variant, query] of Object.entries(variants(name))) {
      const params = new URLSearchParams({ q: query, latitude, longitude });
      const response = await fetch(`${api}/v1/restaurants/search?${params}`);
      const results = response.ok ? await response.json() : [];
      const hit = results.slice(0, 8).some((r) => {
        const got = compact(r.name);
        const wanted = compact(name);
        return (got.includes(wanted) || wanted.includes(got)) && metres(r.latitude, r.longitude, lat, lon) <= 200;
      });
      const tally = (found[variant] ??= [0, 0]);
      tally[0] += hit ? 1 : 0;
      tally[1] += 1;
      if (!response.ok) console.warn(response.status, query);
      // The deployed API allows 100 requests a minute.
      await wait(700);
    }
  }
  console.log(source, Object.entries(found).map(([k, [ok, all]]) => `${k} ${ok}/${all}`).join(" · "));
}
