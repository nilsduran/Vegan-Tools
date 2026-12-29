/**
 * @file pdf-marks.ts
 * @description Looks for the vegan mark of a menu in the PDF itself, without AI: the drawing (its exact
 * shape and colour) or the asterisks that its legend has next to the word "vegan", and the dishes that have it.
 * The judge says that a dish is marked when it only has other icons (docs/decisions.md, 29 December 2026).
 */

import { getDocumentProxy, getResolvedPDFJS } from "unpdf";

interface Box {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Words extends Box {
  text: string;
}
export interface Drawing extends Box {
  colour: string;
  /** Its points, from 0 to 1 over its size, so that two copies of an icon can be compared. */
  shape: number[];
}
type Matrix = [number, number, number, number, number, number];

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const lettersOf = (text: string) => plain(text).replace(/[^\p{L}\p{N}]/gu, "");

/** "Vegà", "Plat 100% vegà", "Productes vegans", "Vegano Vegan": the words of a legend and nothing else. */
const VEGAN = /^vega(?:n|ns|no|nos|na|nas|nes)?$/;
const WITH_VEGAN = new Set("plat plats plato platos dish dishes producte productes producto productos product products 100 es is suitable for".split(" "));
const OTHER_LEGEND = /^(?:(?:plats?|platos?) )?(?:vegetari|sense|sin |gluten|lact|picant|spicy|hot\b|soja|soy|ou\b|huevo|egg|peix|pescado|fish)/;

function isVeganLegend({ text }: Words): boolean {
  if (text.length > 60) return false;
  // "Plat100% vegà" has no space.
  const parts = plain(text).match(/[a-z]+|\d+/g) ?? [];
  return parts.some((part) => VEGAN.test(part)) && parts.every((part) => VEGAN.test(part) || WITH_VEGAN.has(part));
}
const isOtherLegend = ({ text }: Words) => OTHER_LEGEND.test(plain(text));

const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

/** An icon is about as big as a letter: not a photo, a frame or a comma. */
const isIconSized = ({ width, height }: Box) => width >= 3 && height >= 3 && width <= 45 && height <= 45;

type Orders = Awaited<ReturnType<typeof getResolvedPDFJS>>["OPS"];

/** The shapes of one page, from the orders that paint it. */
function drawingsOf(OPS: Orders, page: number, operators: { fnArray: number[]; argsArray: unknown[] }): Drawing[] {
  const drawings: Drawing[] = [];
  const stack: Array<[Matrix, string]> = [];
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  let colour = "";
  const restore = () => { [matrix, colour] = stack.pop() ?? [matrix, colour]; };
  operators.fnArray.forEach((order, index) => {
    const args = operators.argsArray[index] as unknown[];
    if (order === OPS.save) stack.push([matrix, colour]);
    else if (order === OPS.restore || order === OPS.paintFormXObjectEnd) restore();
    else if (order === OPS.transform) matrix = times(matrix, args as unknown as Matrix);
    else if (order === OPS.paintFormXObjectBegin) {
      stack.push([matrix, colour]);
      if (args[0]) matrix = times(matrix, Array.from(args[0] as ArrayLike<number>) as Matrix);
    } else if (order === OPS.setFillRGBColor || order === OPS.setFillGray || order === OPS.setFillCMYKColor) colour = JSON.stringify(args);
    else if (order === OPS.constructPath) {
      const [paint, data, bounds] = args as [number, [ArrayLike<number> | null], ArrayLike<number> | null];
      const path = data?.[0];
      if (!path || !bounds || paint === OPS.endPath) return;
      const [left, bottom, right, top] = Array.from(bounds) as [number, number, number, number];
      const corners = [[left, bottom], [right, bottom], [left, top], [right, top]].map(([x, y]) => [
        matrix[0] * x! + matrix[2] * y! + matrix[4], matrix[1] * x! + matrix[3] * y! + matrix[5],
      ]);
      const xs = corners.map(([x]) => x!);
      const ys = corners.map(([, y]) => y!);
      const box = { page, x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
      if (!isIconSized(box)) return;
      drawings.push({ ...box, colour, shape: shapeOf(Array.from(path), left, bottom, right - left, top - bottom) });
    }
  });
  return drawings;
}

/** How many numbers follow each order of a path: move, line, curve, quadratic curve, close. */
const NUMBERS_AFTER = [2, 2, 6, 4, 0];

function shapeOf(path: number[], left: number, bottom: number, width: number, height: number): number[] {
  const points: number[] = [];
  for (let at = 0; at < path.length;) {
    const numbers = NUMBERS_AFTER[path[at]!];
    if (numbers === undefined) return [];
    if (numbers > 0) points.push((path[at + numbers - 1]! - left) / width, (path[at + numbers]! - bottom) / height);
    at += numbers + 1;
  }
  return points;
}

/** Copies of an icon differ by a few hundredths. */
const SAME_POINT = 0.06;
/** A circle or a square is around any icon. */
const ENOUGH_POINTS = 24;
const sameShape = (a: Drawing, b: Drawing) =>
  a.shape.length === b.shape.length && a.shape.every((value, index) => Math.abs(value - b.shape[index]!) <= SAME_POINT);

const middle = (box: Box) => box.y + box.height / 2;
const gapBetween = (a: Box, b: Box) => Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width));
const isBeside = (a: Box, b: Box) => a.page === b.page && Math.abs(middle(a) - middle(b)) <= Math.max(a.height, b.height, 6) * 0.8;

/** Reading the drawings keeps the server busy: with a long PDF, it is left without an answer. */
const DRAWINGS_BUDGET_MS = 5_000;

/** The text of all the pages, and their drawings when the text has the word that a legend needs. */
async function readPdf(file: Buffer): Promise<{ words: Words[]; drawings: Drawing[] }> {
  // The reader keeps the bytes it is given: it gets a copy.
  const pdf = await getDocumentProxy(new Uint8Array(file));
  const words: Words[] = [];
  for (let page = 1; page <= pdf.numPages; page += 1) {
    for (const item of (await (await pdf.getPage(page)).getTextContent()).items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const [, , , , x, y] = item.transform as Matrix;
      words.push({ page, text: item.str.trim(), x, y, width: item.width, height: item.height });
    }
  }
  const drawings: Drawing[] = [];
  if (!words.some(isVeganLegend) || !words.some(isOtherLegend)) return { words, drawings };
  const { OPS } = await getResolvedPDFJS();
  const deadline = Date.now() + DRAWINGS_BUDGET_MS;
  for (let page = 1; page <= pdf.numPages; page += 1) {
    if (Date.now() > deadline) throw new Error("The PDF takes too long to look at.");
    drawings.push(...drawingsOf(OPS, page, await (await pdf.getPage(page)).getOperatorList()));
  }
  return { words, drawings };
}

/** How far from its word, in points, a legend can have its icon. */
const LEGEND_GAP = 14;

/** Over or under its word, and centred with it. */
const isStacked = (icon: Box, word: Box) =>
  icon.page === word.page
  && Math.abs(icon.x + icon.width / 2 - (word.x + word.width / 2)) <= 8
  && Math.max(icon.y - (word.y + word.height), word.y - (icon.y + icon.height)) <= LEGEND_GAP;

/** Every place where the vegan icon is, without the legend. Undefined when the menu does not have one that can be told apart. */
function veganIcons(words: Words[], drawings: Drawing[]): Box[] | undefined {
  const icons = drawings.filter(({ shape }) => shape.length >= ENOUGH_POINTS);
  const legends = words.filter(isVeganLegend);
  const otherLegends = words.filter(isOtherLegend);
  const beside = (word: Words) => icons.filter((icon) => isBeside(icon, word) && gapBetween(icon, word) <= LEGEND_GAP);
  const stacked = (word: Words) => icons.filter((icon) => isStacked(icon, word));
  for (const nextTo of [beside, stacked]) {
    const others = otherLegends.flatMap(nextTo);
    // A legend explains more than one mark. The word alone, next to a drawing, can be a logo.
    if (others.length === 0) continue;
    for (const legend of legends) {
      const own = nextTo(legend)
        .filter((icon) => !others.some((other) => other !== icon && other.colour === icon.colour && sameShape(other, icon)))
        .sort((a, b) => b.shape.length - a.shape.length)[0];
      if (!own) continue;
      // Often the vegetarian mark is the same drawing in another colour.
      const needsColour = others.some((other) => sameShape(other, own));
      const same = icons.filter((icon) => icon !== own && sameShape(icon, own) && (!needsColour || icon.colour === own.colour));
      if (same.length > 0) return same;
    }
  }
  return undefined;
}

/** "** plato vegano": the asterisks, or another sign, that come before the word in the legend. */
function veganSigns(words: Words[]): Box[] | undefined {
  if (!words.some(isOtherLegend)) return undefined;
  for (const legend of words.filter(({ text }) => /^(?:plato |plat |dish )?vega(?:no|n|)$/.test(plain(text)))) {
    const sign = words
      .filter((word) => /^[*†‡•#^]{1,3}$/.test(word.text) && isBeside(word, legend) && word.x < legend.x && gapBetween(word, legend) <= 40)
      .sort((a, b) => b.x - a.x)[0];
    const same = words.filter((word) => sign && word !== sign && (word.text === sign.text || word.text.startsWith(`${sign.text} `))
      && !words.some((other) => isVeganLegend(other) && isBeside(word, other) && other.x > word.x && gapBetween(word, other) <= 40));
    if (same.length > 0) return same;
  }
  return undefined;
}

/** The places where a dish is named: "Dim Sum (Vegetariano)" can be under "Dim Sum", as "Vegetariano". */
function placesOf(name: string, words: Words[]): Words[] {
  const starts = (wanted: string) => words.filter(({ text }) => {
    const letters = lettersOf(text);
    return letters.length >= 3 && (wanted.startsWith(letters) || letters.startsWith(wanted));
  });
  const whole = lettersOf(name);
  // The longest match wins: "Tarta sacher con helado" over "Tarta sacher".
  const best = (found: Words[]) => {
    const like = ({ text }: Words) => Math.min(lettersOf(text).length, whole.length) - Math.max(0, lettersOf(text).length - whole.length) / 100;
    const most = Math.max(...found.map(like));
    return found.filter((word) => like(word) === most);
  };
  const variant = name.match(/(?::\s*|\()([^():]+)\)?\s*$/)?.[1];
  // "(3 uni)" is how many come, and is not a variant.
  const alone = variant && !/\d/.test(variant) ? words.filter(({ text }) => lettersOf(text) === lettersOf(variant)) : [];
  return alone.length > 0 ? alone : best(starts(whole));
}

/** How far an icon is from the name of its dish: on the same line, or some lines below it. */
function distance(icon: Box, name: Box): number {
  if (icon.page !== name.page) return Infinity;
  if (isBeside(icon, name)) return gapBetween(icon, name);
  const below = middle(name) - middle(icon);
  return below > 0 ? below + 2 * gapBetween(icon, name) : Infinity;
}

/**
 * Whether each dish has the vegan mark of the menu next to it. Undefined when the file cannot tell: the
 * menu has no such mark, it is a picture, or the dish is not found or is named in several places.
 */
export function veganMarksIn(words: Words[], drawings: Drawing[], dishes: Array<{ name: string }>): Array<boolean | undefined> {
  const icons = veganIcons(words, drawings) ?? veganSigns(words);
  if (!icons) return dishes.map(() => undefined);
  const places = dishes.map(({ name }) => placesOf(name, words));
  const names = new Set(places.flat());
  // A mark that touches other words is theirs: a sauce that the copy left out, for example.
  const owners = (icon: Box) => words.filter((word) => names.has(word)
    || (lettersOf(word.text).length >= 3 && isBeside(icon, word) && gapBetween(icon, word) <= LEGEND_GAP));
  const marked = new Set(icons.map((icon) => owners(icon).reduce<Words | undefined>((nearest, name) =>
    distance(icon, name) < (nearest ? distance(icon, nearest) : Infinity) ? name : nearest, undefined)));
  return places.map((found) => {
    const having = found.filter((place) => marked.has(place)).length;
    return having > 0 && having === found.length ? true : having === 0 && found.length > 0 ? false : undefined;
  });
}

export async function veganMarksInPdf(file: Buffer, dishes: Array<{ name: string }>): Promise<Array<boolean | undefined>> {
  try {
    const { words, drawings } = await readPdf(file);
    return veganMarksIn(words, drawings, dishes);
  } catch {
    return dishes.map(() => undefined);
  }
}
