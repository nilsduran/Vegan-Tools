/** The drawing of a place on the map. Kept apart from Leaflet so it can be tested. */
import type { RestaurantDiet } from "@vegan-tools/domain";
import { glyphSvg, isGlyphName } from "./cuisine-glyph";

export const DIET_COLOURS: Record<RestaurantDiet | "unknown", string> = {
  all_vegan: "var(--diet-vegan)",
  vegetarian: "var(--diet-vegetarian)",
  vegan_options: "var(--diet-mixed)",
  unknown: "var(--diet-mixed)",
};

const DROP =
  "M25 1.5C12 1.5 1.500 12 1.500 25c0 15 12 25.500 20.200 38.500 1.600 2.500 5 2.500 6.600 0C36.500 50.500 48.500 40 48.500 25 48.500 12 38 1.500 25 1.500Z";
const RATING_SIZE = 12.5;

export interface PinOptions {
  diet: RestaurantDiet | "unknown";
  /** Drawing of the cuisine (utils/cuisine.ts). */
  cuisine: string;
  featured: boolean;
  selected: boolean;
  hovered?: boolean;
  /** Already formatted; left out, the pin shows no rating. */
  rating?: string;
}

/** Every pin has the same size, except the one that is open. */
export function pinSize(selected: boolean): [width: number, height: number] {
  return selected ? [60, 79] : [44, 58];
}

export function pinHtml({ diet, cuisine, featured, selected, hovered, rating }: PinOptions): string {
  const [width, height] = pinSize(selected);
  const colour = DIET_COLOURS[diet];
  const pillWidth = RATING_SIZE * 1.4 + 5;
  const pillHeight = RATING_SIZE * 1.12;
  const edge = featured
    ? `<path d="${DROP}" fill="none" stroke="#7a5200" stroke-width="7.6"/>`
    : "";
  const pill = rating
    ? `<rect class="map-pin-rating" x="${25 - pillWidth / 2}" y="${43.5 - pillHeight / 2}" width="${pillWidth}" height="${pillHeight}" rx="${pillHeight / 2}" fill="#fff" style="stroke:${colour}" stroke-width="2.4" paint-order="stroke"/>` +
      `<text x="25" y="${43.5 + RATING_SIZE * 0.35}" text-anchor="middle" font-size="${RATING_SIZE}">${rating}</text>`
    : "";
  const state = `${featured ? " featured" : ""}${selected ? " selected" : ""}${hovered ? " hovered" : ""}`;
  return (
    `<div class="map-pin${state}" style="width:${width}px;height:${height}px">` +
    `<svg class="map-pin-shape" width="${width}" height="${height}" viewBox="0 0 50 66" aria-hidden="true">${edge}` +
    `<path d="${DROP}" style="fill:${colour}" stroke="${featured ? "url(#map-pin-gold)" : "#fff"}" stroke-width="${featured ? 6 : 4}" paint-order="stroke"/>` +
    `<circle cx="25" cy="22.400" r="16" fill="#fff"/>${pill}</svg>` +
    `<span class="map-pin-face">${glyphSvg(isGlyphName(cuisine) ? cuisine : "cutlery", selected ? 30 : 21)}</span></div>`
  );
}
