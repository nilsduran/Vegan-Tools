/**
 * @file city-page-html.ts
 * @description The HTML of a city page (/barcelona/, /girona/...) written at build time, so that a search engine finds
 * the vegan venues of a city without running JavaScript. The venues are the curated ones (100% vegan by contract).
 * vite.config.ts writes these pages; the app takes over when it starts, as it does with /privacy/.
 */

export interface CityVenue {
  id: string;
  name: string;
  address: string;
  cuisine: string;
  latitude: number;
  longitude: number;
}

export interface City {
  slug: string;
  name: string;
  /** Plain text, in Catalan: the page is for Catalan searches. */
  intro: string;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/** JSON-LD for search engines: one Restaurant per venue. Serialised with <, > and & escaped so it cannot close the script tag. */
export function restaurantJsonLd(venues: CityVenue[], origin: string): string {
  const data = {
    "@context": "https://schema.org",
    "@graph": venues.map((venue) => ({
      "@type": "Restaurant",
      "@id": `${origin}/restaurant/${venue.id}`,
      name: venue.name,
      address: venue.address,
      servesCuisine: venue.cuisine,
      geo: { "@type": "GeoCoordinates", latitude: venue.latitude, longitude: venue.longitude },
      url: `${origin}/restaurant/${venue.id}`,
    })),
  };
  return JSON.stringify(data).replace(/[<>&]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** The static body of a city page: the list of venues, each linked to its own page. */
export function cityPageBody(city: City, venues: CityVenue[]): string {
  const items = venues
    .map((venue) => `<li><a href="/restaurant/${escapeHtml(venue.id)}">${escapeHtml(venue.name)}</a> · ${escapeHtml(venue.cuisine)} · ${escapeHtml(venue.address)}</li>`)
    .join("");
  return `<main><h1>Restaurants vegans a ${escapeHtml(city.name)}</h1><p>${escapeHtml(city.intro)}</p><ul>${items}</ul></main>`;
}
