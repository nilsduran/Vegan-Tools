/**
 * The one list of cuisines: the drawing on the pin and the cards, the words on a place
 * and the filters all come from here.
 *
 * A group is what gets a drawing and a filter. Its words are more concrete (Thai is shown
 * as Thai, under the Asian drawing). Kept outside RestaurantMap so pages without a map
 * do not pull in Leaflet.
 */
import type { RestaurantCandidate } from "@vegan-tools/domain";
import type { CatalanPhraseKey } from "../i18n";
import type { GlyphName } from "./cuisine-glyph";

export type CuisineSubject = Pick<RestaurantCandidate, "name" | "cuisine" | "tags">;
export interface CuisineTag {
  icon: GlyphName;
  label: CatalanPhraseKey;
}

type Word = [pattern: RegExp, label: CatalanPhraseKey];

export interface CuisineGroup {
  id: Exclude<GlyphName, "cutlery">;
  label: CatalanPhraseKey;
  /** Narrower groups that its filter also finds: Japanese food is Asian food. */
  includes?: GlyphName[];
  /** Concrete words, shown instead of the name of the group. */
  words?: Word[];
  /** Words that only say which group it is. */
  also?: RegExp;
  /** Words too common in a name to be read there; only in the cuisine and the tags. */
  data?: RegExp;
  /** A side of the place (it also sells sandwiches): draws it only if nothing else does. */
  side?: Word[];
}

/** In order: the first one that matches draws the place, so the more telling ones go first. */
export const CUISINE_GROUPS: CuisineGroup[] = [
  { id: "icecream", label: "Ice cream", also: /\b(ice cream|gelat|gelats|gelateria|helado|helados|heladeria|gelato)\b/ },
  { id: "japanese", label: "Japanese", words: [[/\b(sushi\w*|maki|nigiri)\b/, "Sushi"]], also: /\b(japo|japan\w*|japon\w*|udon|soba)\b/ },
  {
    id: "italian",
    label: "Italian",
    words: [[/\b(pizz\w*|focaccia|calzone)\b/, "Pizza"], [/\b(pasta|lasagn\w*|spaghetti|ravioli|gnocchi)\b/, "Pasta"]],
    also: /\b(itali\w*|trattoria|tagliatella)\b/,
  },
  { id: "burger", label: "Burgers", side: [[/\b(sandwich\w*|entrepa\w*|bocateria)\b/, "Sandwiches"]], also: /(burger|\bhamburg|\bjunk food\b|\bfries\b)/ },
  {
    id: "kebab",
    label: "Middle Eastern",
    words: [
      [/(kebab|shawarma|\bdoner\b)/, "Kebab"],
      [/\bfalafel\b/, "Falafel"],
      [/\b(lebanese|libanes\w*)\b/, "Lebanese"],
      [/\b(turkish|turc|turco)\b/, "Turkish"],
      [/\b(moroccan|marroqui\w*)\b/, "Moroccan"],
      [/\b(ethiopian|etiop\w*)\b/, "Ethiopian"],
      [/\b(african|africa\w*)\b/, "African"],
    ],
    also: /\b(middle eastern|oriental|orient mitja|syrian|siria\w*|hummus|pita)\b/,
  },
  {
    id: "latin",
    label: "Latin American",
    words: [
      [/\b(mexic\w*|taco|tacos|taqueria|burrito\w*|quesadilla\w*|guacamole)\b/, "Mexican"],
      [/\b(peru\w*)\b/, "Peruvian"],
      [/\b(argentin\w*)\b/, "Argentinian"],
      [/\b(colombia\w*)\b/, "Colombian"],
      [/\b(venezuel\w*|arepa\w*)\b/, "Venezuelan"],
      [/\b(brazil\w*|brasile\w*)\b/, "Brazilian"],
    ],
    also: /\b(latin|latin american|latino\w*|llatino\w*)\b/,
  },
  {
    id: "asian",
    label: "Asian",
    includes: ["japanese"],
    words: [
      [/\b(thai|pad thai|tailand\w*)\b/, "Thai"],
      [/\b(chinese|china|chino|xina|xines\w*|canton\w*|dim sum|dumpling\w*|gyoza\w*)\b/, "Chinese"],
      [/\b(viet\w*|pho)\b/, "Vietnamese"],
      [/\b(korean|corea\w*)\b/, "Korean"],
      [/\b(india|indian|indi|hindu|nepal\w*|curry|masala|tandoori)\b/, "Indian"],
      [/\bramen\w*/, "Ramen"],
    ],
    also: /\b(asian|asia|asiat\w*|noodle\w*|wok)\b/,
  },
  { id: "catalan", label: "Catalan cuisine", also: /\b(catalan\w*|masia|calcot\w*)\b/ },
  { id: "grill", label: "Grill", also: /\b(grill|bbq|barbecue|barbacoa|brasa|braseria|parrilla|steak\w*)\b/ },
  { id: "local", label: "Local cuisine", data: /\b(regional|local|traditional)\b/ },
  {
    id: "tapas",
    label: "Tapas",
    words: [[/\b(paella|arros|arroz|arrosseria|rice)\b/, "Paella"], [/\bmediterran\w*\b/, "Mediterranean"]],
    also: /\b(tapa|tapas|tapes|pincho\w*|pintxo\w*|platets|spanish|bistrot)\b/,
  },
  { id: "creative", label: "Creative", data: /\b(creative|creativa|fusion|haute cuisine|signature)\b/ },
  {
    id: "coffee",
    label: "Café",
    words: [
      [/\b(brunch|breakfast|esmorzar\w*)\b/, "Brunch"],
      [/\b(cafe\w*|caffe|coffee\w*|matcha|chai|espresso|tea)\b/, "Café"],
    ],
  },
  {
    id: "bakery",
    label: "Bakery",
    words: [
      [/\b(bakery|fleca|forn|panader\w*|panaderia|boulangerie|bread)\b/, "Bakery"],
      [/\b(pastiss\w*|pasteler\w*|pastry|croissant\w*|cake\w*|donut\w*|dolc\w*)\b/, "Pastry shop"],
    ],
  },
  {
    id: "bar",
    label: "Bar",
    words: [[/\b(beer|cervesa|cerveza|cerveceria|cerveseria|brew\w*)\b/, "Craft Beer"], [/\b(cocktail\w*|coctel\w*|copas)\b/, "Cocktails"]],
    also: /^bar\b/,
    data: /(?<!\b(wine|juice|salad|snack) )\bbar\b|\bpub\b/,
  },
];

/** Food without a drawing of its own: the cutlery, with its word. */
const PLAIN_WORDS: Word[] = [[/\b(poke|bowls|salad\w*|amanida\w*|ensalada\w*|healthy)\b/, "Poke & Salads"]];

function plain(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[_;,/\-]+/g, " ").trim();
}

function wordTags(id: CuisineGroup["id"], words: Word[] | undefined, found: (pattern: RegExp) => boolean): CuisineTag[] {
  return (words ?? []).filter(([pattern]) => found(pattern)).map(([, label]) => ({ icon: id, label }));
}

export function getCuisineTags(place: CuisineSubject): CuisineTag[] {
  const name = plain(place.name || "");
  const data = plain([place.cuisine ?? "", ...(place.tags ?? [])].join(" , "));
  const found = (pattern: RegExp) => pattern.test(name) || pattern.test(data);
  const tags = CUISINE_GROUPS.flatMap((group): CuisineTag[] => {
    const words = wordTags(group.id, group.words, found);
    if (words.length > 0) return words;
    const matches = (group.also && found(group.also)) || group.data?.test(data);
    return matches ? [{ icon: group.id, label: group.label }] : [];
  });
  for (const group of CUISINE_GROUPS) tags.push(...wordTags(group.id, group.side, found));
  tags.push(...PLAIN_WORDS.filter(([pattern]) => found(pattern)).map(([, label]): CuisineTag => ({ icon: "cutlery", label })));
  return tags;
}

export interface CuisineMatch {
  group: CuisineGroup["id"];
  /** Absent when the whole group was asked for. */
  word?: CatalanPhraseKey;
  label: CatalanPhraseKey;
}

/**
 * The cuisines a typed text may mean: the start of a name, in either language, or a word the
 * places themselves use ("tailandès", "sushi"). `translate` gives the name on screen.
 */
export function findCuisines(text: string, translate: (label: CatalanPhraseKey) => string): CuisineMatch[] {
  const query = plain(text);
  if (query.length < 3) return [];
  const all = CUISINE_GROUPS.flatMap((group) => [
    { group: group.id, label: group.label, pattern: group.also, word: undefined as CatalanPhraseKey | undefined },
    ...[...(group.words ?? []), ...(group.side ?? [])].map(([pattern, word]) => ({ group: group.id, label: word, pattern, word })),
  ]);
  const starts = (name: string) => ` ${plain(name)}`.includes(` ${query}`);
  const seen = new Set<string>();
  return all
    .filter((c) => starts(translate(c.label)) || starts(c.label) || (c.pattern?.exec(query)?.[0] === query))
    .filter((c) => !seen.has(translate(c.label)) && seen.add(translate(c.label)))
    .slice(0, 5)
    .map(({ group, word, label }) => ({ group, word, label }));
}

/** The filters that show one cuisine. */
export function cuisineFilterIds({ group, word }: CuisineMatch): string[] {
  return word ? [group, wordFilterId(group, word)] : [group];
}

/** The filters with one more cuisine. Asking for a whole group forgets the words chosen in it. */
export function addCuisine(filters: string[], match: CuisineMatch): string[] {
  const kept = match.word ? filters : filters.filter((id) => !id.startsWith(`${match.group}:`));
  return [...kept, ...cuisineFilterIds(match).filter((id) => !kept.includes(id))];
}

/** The drawing of a place: its most telling group, or the cutlery. */
export function getCuisineIcon(place: CuisineSubject): GlyphName {
  return getCuisineTags(place)[0]?.icon ?? "cutlery";
}

/** Filter ids that links shared before the groups may still carry. */
export const OLD_FILTER_IDS: Record<string, CuisineGroup["id"]> = {
  cafe: "coffee",
  brunch: "coffee",
  bakery_pastry: "bakery",
  ice_cream: "icecream",
  sushi: "japanese",
  mexican: "latin",
  indian: "asian",
  falafel: "kebab",
  paella: "tapas",
  mediterranean: "tapas",
};

/** The words of a group on a place, with the narrower groups its filter also finds. */
export function getGroupWords(place: CuisineSubject, id: CuisineGroup["id"]): CatalanPhraseKey[] {
  const ids: GlyphName[] = [id, ...(CUISINE_GROUPS.find((group) => group.id === id)?.includes ?? [])];
  return [...new Set(getCuisineTags(place).filter((tag) => ids.includes(tag.icon)).map((tag) => tag.label))];
}

/** A word's filter id: its group, then the word. */
export const wordFilterId = (id: CuisineGroup["id"], word: CatalanPhraseKey) => `${id}:${word}`;

export function hasCuisine(place: CuisineSubject, id: CuisineGroup["id"]): boolean {
  return getGroupWords(place, id).length > 0;
}
