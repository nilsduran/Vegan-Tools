/**
 * @file menu-translate.ts
 * @description Third step of reading a menu: names and descriptions in English and Catalan.
 */

import { MENU_TRANSLATE_MODEL } from "./gemini-models.js";
import { chat } from "./openrouter.js";

export interface Translation {
  name: string;
  nameCa: string;
  description: string;
  descriptionCa: string;
  /** What could be left out to make the dish vegan ("Without the cheese"); only some dishes have it. */
  without?: string;
  withoutCa?: string;
}

const DISHES_PER_REQUEST = 40;

const textOf = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** What could be translated, by position. */
async function translateBatch(texts: Array<{ name: string; text: string }>): Promise<Array<Translation | undefined>> {
  const list = texts.map(({ name, text }, index) => `${index + 1}|${name}|${text || "-"}`).join("\n");
  const answer = await chat({
    feature: "menu_translate",
    model: MENU_TRANSLATE_MODEL,
    json: true,
    maxTokens: 9_000,
    timeoutMs: 50_000,
    content: `Translate these restaurant dishes into English and Catalan. Keep proper nouns and dish names that are customary in the language. Do not add, explain or drop ingredients. Leave out prices and dietary marks. Answer only with JSON: {"dishes":[{"n":1,"en":"name in English","ca":"name in Catalan","den":"description in English","dca":"description in Catalan"}]}. One object per dish, in the same order; "" when there is no description. Only when a dish has no meat or fish and its one ingredient of animal origin is an extra that the kitchen can simply leave out (cheese on top, a sauce such as aioli, a glaze), add "wen": "Without the ..." and "wca": "Sense ...". Never when the dish is built on that ingredient, when there are several, or when you are not sure.\n\n${list}`,
  });
  const translated: Array<Translation | undefined> = texts.map(() => undefined);
  const parsed = JSON.parse(answer.replace(/^\s*```(?:json)?|```\s*$/g, "")) as { dishes?: Array<Record<string, unknown>> };
  for (const dish of parsed.dishes ?? []) {
    const index = Number(dish.n) - 1;
    const name = textOf(dish.en);
    const nameCa = textOf(dish.ca);
    if (!texts[index] || !name || !nameCa) continue;
    const without = textOf(dish.wen);
    const withoutCa = textOf(dish.wca);
    translated[index] = {
      name, nameCa, description: textOf(dish.den), descriptionCa: textOf(dish.dca),
      ...(without && withoutCa && { without, withoutCa }),
    };
  }
  return translated;
}

/** What cannot be translated stays as it is printed. */
export async function translateDishes(texts: Array<{ name: string; text: string }>): Promise<Translation[]> {
  const batches: Array<Array<{ name: string; text: string }>> = [];
  for (let start = 0; start < texts.length; start += DISHES_PER_REQUEST) batches.push(texts.slice(start, start + DISHES_PER_REQUEST));
  const attempt = (batch: Array<{ name: string; text: string }>) =>
    translateBatch(batch).catch((): Array<Translation | undefined> => batch.map(() => undefined));

  const translated = (await Promise.all(batches.map(attempt))).flat();
  const missing = translated.flatMap((translation, index) => (translation ? [] : [index]));
  if (missing.length > 0 && missing.length <= DISHES_PER_REQUEST) {
    const again = await attempt(missing.map((index) => texts[index]!));
    missing.forEach((index, position) => { translated[index] = again[position]; });
  }
  return texts.map(({ name, text }, index) =>
    translated[index] ?? { name, nameCa: name, description: text, descriptionCa: text });
}
