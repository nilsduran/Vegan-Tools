/**
 * @file search-text.ts
 * @description How the text of a restaurant search is read: people type "Restaurant Bella's", "bellas"
 * or "Cafe Suizo" for places that maps call "Bella's", "Bella’s" or "Cafè Suizo".
 */

/** Lower case, without accents or apostrophes; any other punctuation becomes one space. */
export function searchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Words that say what kind of place it is, and are often not part of its name on the map. */
const VENUE_WORDS = new Set(["restaurant", "restaurante", "ristorante", "bar", "cafe", "cafeteria"]);

/**
 * The text without the kind of place before or after the name, keeping what was typed: "Restaurant
 * Bella's" → "Bella's". A search for only a kind of place ("bar") is left as it is.
 */
export function coreName(value: string): string {
  const words = value.trim().split(/\s+/);
  const isVenueWord = (word: string | undefined) => VENUE_WORDS.has(searchText(word ?? ""));
  let start = 0;
  let end = words.length;
  while (start < end && isVenueWord(words[start])) start++;
  while (end > start && isVenueWord(words[end - 1])) end--;
  return start === end ? value.trim() : words.slice(start, end).join(" ");
}
