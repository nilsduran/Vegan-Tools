/**
 * @file menu-judge.ts
 * @description Second step of reading a menu: Gemini Decision 2 says what each dish is, with the
 * original menu in front of it and not only the copy. It answers with probabilities, not with text.
 */

import { geminiBudget } from "./gemini-budget.js";
import { MENU_JUDGE_MODEL } from "./gemini-models.js";
import type { Upload } from "./menu-analyzer.js";
import type { CopiedDish } from "./menu-copy.js";
import { recordGeminiCall } from "./usage-counters.js";
import type { DietVerdict } from "@vegan-tools/domain";

export interface Judgement {
  verdict: DietVerdict;
  /** The menu says that it can be asked for in a vegan version. */
  onRequest: boolean;
  /** The menu itself says that it is vegan, with a word, a mark or the title of its section. */
  marked: boolean;
  /** The menu prints next to it the mark of milk, egg, fish or shellfish. */
  animalAllergen?: boolean;
  /** The menu marks its vegan dishes, and this one does not have the mark (pdf-marks.ts). */
  unmarked?: boolean;
  /** Its vegan mark has been found in the PDF itself (pdf-marks.ts). */
  confirmed?: boolean;
}

export type Question = { type: "choice"; instructions: string; criteria: Record<string, string> };
type Probabilities = Record<string, number>;

/** Each menu gives its marks its own meaning, so its legend decides. */
const MARKS = "Marks and icons mean what this menu's legend says; menus differ. Without a legend: if both V and VG appear, V is vegetarian and VG is vegan; if both V and VEG appear, V is vegan and VEG is vegetarian; a V alone does not say which. A mark for a vegan option (OV, VO) means the dish itself is not vegan.";
const HAS_MARK = /\b(?:O\.?V|V\.?O|VG|VEG|V)\b/;

/** Shorter options lost vegan dishes (docs/decisions.md, 28 December 2026). */
const DIET_OPTIONS = {
  non_vegetarian: "Has or normally has meat, fish, stock, lard or gelatine.",
  probably_vegan: "Normally made with nothing of animal origin, but the menu does not confirm it.",
  probably_vegetarian: "Normally made without meat or fish, but the menu does not confirm it.",
  unknown: "The name and the menu do not tell what it is made of.",
  vegan: "Nothing of animal origin: its ingredients, its mark or its section make it clear.",
  vegan_on_request: "It can be made vegan on request, but as printed it has or may have something of animal origin.",
  vegetarian: "No meat or fish, but it has or normally has dairy, egg or honey.",
};

const MARKED_OPTIONS = {
  yes: "A word, a mark explained by the menu, or the title of its section says that this dish is vegan.",
  no: "Nothing printed says it: only its ingredients suggest it.",
};

const ALLERGEN_OPTIONS = {
  yes: "An icon, number or letter for milk, egg, fish, crustaceans or molluscs is printed next to it.",
  no: "None of these is printed next to it.",
};

/** Cross-contamination is not an ingredient: only what goes into the dish decides its diet (allergen icons are asked on their own). */
const NOT_CONTAMINATION = "Only the ingredients of the dish decide this. Shared fryers, shared equipment or cross-contamination notes, such as \"possible cross-contamination\" or \"may share oil\", do not make a dish non-vegan or non-vegetarian. A dish with only plant ingredients, such as fried potatoes, is vegan unless one of its own ingredients is of animal origin.";

/** Called vegan only with this much certainty. */
const SURE = 0.7;

export function dietOf(probabilities: Probabilities): Pick<Judgement, "verdict" | "onRequest"> {
  const p = (option: keyof typeof DIET_OPTIONS) => probabilities[option] ?? 0;
  if (p("vegan") >= SURE) return { verdict: "vegan", onRequest: false };
  if (p("vegan") + p("probably_vegan") >= SURE) return { verdict: "probably_vegan", onRequest: false };
  const onRequest = p("vegan_on_request") >= 0.5;
  const vegetarian = p("vegetarian") + p("probably_vegetarian");
  if (onRequest) {
    // What it is as printed comes from the rest of the answer, when it says anything.
    if (p("non_vegetarian") >= vegetarian && p("non_vegetarian") >= 0.1) return { verdict: "non_vegetarian", onRequest };
    return { verdict: vegetarian >= 0.1 ? "probably_vegetarian" : "unknown", onRequest };
  }
  if (p("non_vegetarian") >= 0.5) return { verdict: "non_vegetarian", onRequest };
  if (vegetarian >= 0.5) return { verdict: p("vegetarian") >= p("probably_vegetarian") ? "vegetarian" : "probably_vegetarian", onRequest };
  return { verdict: "unknown", onRequest };
}

/** The whole menu is sent, and paid, again with each request. */
const QUESTIONS_PER_REQUEST = 200;
const TIMEOUT_MS = 30_000;

/** The original menu, as the decisions API takes it. */
function menuInput(upload: Upload, dishes: CopiedDish[], legend: string): unknown[] {
  const marks = legend || dishes.some((dish) => HAS_MARK.test(`${dish.name} ${dish.text}`));
  const head = `Dishes of a restaurant menu.${marks ? ` ${MARKS}` : ""}${legend ? ` Legend of this menu: ${legend}` : ""}`;
  if (upload.mimetype.startsWith("text/")) return [{ type: "text", text: `${head}\n\nMENU:\n${upload.buffer.toString("utf8")}` }];
  const type = upload.mimetype === "application/pdf" ? "document" : "image";
  return [
    { type: "text", text: `${head} The ${type} is the menu.` },
    { type, mime_type: upload.mimetype, data: upload.buffer.toString("base64") },
  ];
}

export async function decide(
  input: unknown[],
  questions: Question[],
  feature = "menu_judge",
  /** A menu is judged even over the limit: copying it is already paid. */
  evenOverLimit = true,
): Promise<Probabilities[]> {
  const reservation = await geminiBudget.reserve(MENU_JUDGE_MODEL, evenOverLimit);
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/decisions", {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      body: JSON.stringify({
        model: MENU_JUDGE_MODEL,
        input,
        questions: Object.fromEntries(questions.map((question, index) => [`d${index}`, question])),
      }),
    });
    if (!response.ok) throw new Error(`${MENU_JUDGE_MODEL} ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const body = (await response.json()) as {
      answers?: Record<string, { probabilities?: Probabilities }>;
      usage?: { total_input_tokens?: number };
    };
    const tokens = body.usage?.total_input_tokens;
    reservation.settle(tokens === undefined ? undefined : { promptTokenCount: tokens });
    recordGeminiCall(feature, { usageMetadata: { totalTokenCount: tokens } });
    // An answer that is missing is a doubt, never a vegan dish.
    return questions.map((_, index) => body.answers?.[`d${index}`]?.probabilities ?? {});
  } catch (error) {
    if (error instanceof Error && /Timeout|Abort/.test(error.name)) reservation.abandon();
    else reservation.release();
    throw error;
  }
}

/** Asks everything, in several requests when it is long, and once more what fails. */
async function decideAll(input: unknown[], questions: Question[]): Promise<Probabilities[]> {
  const batches: Question[][] = [];
  for (let start = 0; start < questions.length; start += QUESTIONS_PER_REQUEST) {
    batches.push(questions.slice(start, start + QUESTIONS_PER_REQUEST));
  }
  return (await Promise.all(batches.map((batch) => decide(input, batch).catch(() => decide(input, batch))))).flat();
}

const placeOf = (dish: CopiedDish) => `"${dish.name}"${dish.price ? ` (${dish.price})` : ""}`;
const sectionOf = (dish: CopiedDish) => (dish.section ? ` Section: ${dish.section}.` : "");

/** What each dish of one file is, in the same order. Throws when the judge does not answer. */
export async function judgeDishes(upload: Upload, dishes: CopiedDish[], legend: string): Promise<Judgement[]> {
  if (dishes.length === 0) return [];
  const input = menuInput(upload, dishes, legend);
  const answers = await decideAll(input, dishes.map((dish) => ({
    type: "choice",
    instructions: `On this menu, is the dish ${placeOf(dish)} vegan, vegetarian or neither?${sectionOf(dish)} ${NOT_CONTAMINATION}`,
    criteria: DIET_OPTIONS,
  })));
  const judged = answers.map((answer): Judgement => ({ ...dietOf(answer), marked: false }));

  // A croquette is only believed to be vegan when the menu says so (doubtVagueDishes), and the icons of
  // allergens are asked about on their own: judging the dish, "Cheela (Vegano)" with a milk icon was vegan.
  const vegan = judged.flatMap(({ verdict }, index) => (verdict === "vegan" ? [index] : []));
  const isText = upload.mimetype.startsWith("text/");
  const toCheck = isText ? vegan : judged.flatMap(({ verdict }, index) => (/vegan/.test(verdict) ? [index] : []));
  if (toCheck.length === 0) return judged;
  const says = (index: number): Question => ({
    type: "choice",
    instructions: `Does this menu itself say that the dish ${placeOf(dishes[index]!)} is vegan?${sectionOf(dishes[index]!)}`,
    criteria: MARKED_OPTIONS,
  });
  const allergens = (index: number): Question => ({
    type: "choice",
    instructions: `Does this menu mark the dish ${placeOf(dishes[index]!)} with an allergen of animal origin?${sectionOf(dishes[index]!)}`,
    criteria: ALLERGEN_OPTIONS,
  });
  const answersToChecks = await decideAll(input, [...vegan.map(says), ...toCheck.map(allergens)]).catch((): Probabilities[] => []);
  const isSure = (position: number) => (answersToChecks[position]?.yes ?? 0) >= SURE;
  vegan.forEach((index, position) => { judged[index]!.marked = isSure(position); });
  toCheck.forEach((index, position) => {
    if (isSure(vegan.length + position)) judged[index] = { verdict: "unknown", onRequest: false, marked: false, animalAllergen: true };
    // Nobody has looked at its icons.
    else if (!answersToChecks[vegan.length + position]?.no) judged[index]!.verdict = "probably_vegan";
  });
  return judged;
}
