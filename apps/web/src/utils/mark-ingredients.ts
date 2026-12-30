import { classifyIngredients, type IngredientFinding } from "@vegan-tools/domain";

export interface IngredientPart {
  text: string;
  marked: boolean;
}

/** Between two of these there is one ingredient. */
const SEPARATOR = /[,;:()[\]{}./•|*\n]/;

/** The text as the classifier reads it (no accents, no capitals), and where each letter was. */
function fold(text: string): { folded: string; origin: number[] } {
  let folded = "";
  const origin: number[] = [];
  let index = 0;
  for (const letter of text) {
    const plain = letter
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/œ/g, "oe")
      .replace(/æ/g, "ae")
      .replace(/ß/g, "ss");
    for (let i = 0; i < plain.length; i++) origin.push(index);
    folded += plain;
    index += letter.length;
  }
  return { folded, origin };
}

/** "serum lactic", also when the label has a percentage or a hyphen in between; "e120", also as "E 120". */
function toPattern(alias: string): RegExp | undefined {
  const words = fold(alias).folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length === 0) return undefined;
  const source = words.map((word) => word.replace(/^e(?=\d)/, "e[\\s‐-—-]*")).join("[^\\p{L}\\p{N}]+(?:\\d+[^\\p{L}\\p{N}]+)*");
  // Whole words only: "llet" must not mark part of "galleta".
  return new RegExp(`(?<![\\p{L}\\p{N}])${source}(?![\\p{L}\\p{N}])`, "gu");
}

const isAnimal = ({ status }: IngredientFinding) => status === "vegetarian" || status === "non_vegetarian";

/** On its own, "llet de coco" is not animal, although "llet" was found elsewhere in the list. */
function isAnimalHere(folded: string, start: number, end: number): boolean {
  let from = start;
  let to = end;
  while (from > 0 && !SEPARATOR.test(folded[from - 1]!)) from--;
  while (to < folded.length && !SEPARATOR.test(folded[to]!)) to++;
  return classifyIngredients(folded.slice(from, to)).findings.some(isAnimal);
}

/** Between two of these there is one ingredient judged by Decision 2 (`ingredientParts`). */
const PART_EDGE = /[,;:()[\]{}•·、，（）*_"\n]|\. |\.$| [-–] /;

/** An ingredient that the model judged: marked where it stands as a whole ingredient. */
function isWholePart(folded: string, start: number, end: number): boolean {
  const percentage = /\d+(?:[.,]\d+)?\s*%/g;
  const before = folded.slice(0, start).replace(percentage, "").trimEnd();
  const after = folded.slice(end).replace(percentage, "").trimStart();
  return (!before || PART_EDGE.test(before.slice(-2))) && (!after || PART_EDGE.test(after.slice(0, 2)));
}

/**
 * Splits the ingredient list around the words that were recognised as animal. Unmarked words
 * read as fine, so when one of the animal ingredients cannot be located, nothing is marked.
 */
export function markIngredients(original: string, findings: IngredientFinding[]): IngredientPart[] {
  const text = original.normalize("NFC");
  const plain = [{ text, marked: false }];
  const { folded, origin } = fold(text);
  const marks = new Set<number>();
  for (const finding of findings.filter(isAnimal)) {
    const pattern = toPattern(finding.matchedAlias);
    const places = pattern ? [...folded.matchAll(pattern)].map((match) => [match.index, match.index + match[0].length] as const) : [];
    const here = finding.id.startsWith("part:") ? isWholePart : isAnimalHere;
    const animal = places.filter(([start, end]) => here(folded, start, end));
    if (animal.length === 0) return plain;
    for (const [start, end] of animal) {
      for (let i = origin[start]!; i < (origin[end] ?? text.length); i++) marks.add(i);
    }
  }
  if (marks.size === 0) return plain;
  const parts: IngredientPart[] = [];
  for (let index = 0; index < text.length; index++) {
    const marked = marks.has(index);
    const last = parts.at(-1);
    if (last?.marked === marked) last.text += text[index];
    else parts.push({ text: text[index]!, marked });
  }
  return parts;
}
