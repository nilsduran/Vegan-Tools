/**
 * @file label-reading.ts
 * @description What the AI is asked about a photographed ingredient list, besides copying it:
 * which ingredients are animal, which could be and which words it does not understand.
 * The verdict is given by classifyLabel (packages/domain), together with the rules.
 */

import { FinishReason, Type } from "@google/genai";
import type { LabelReading } from "@vegan-tools/domain";
import type { GenerateResult } from "./gemini.js";

export const LABEL_READING_RULES = `Read the ingredient list for people who are vegan. It can be in any language and the photo can be hard to read: judge what each word most probably is.
- "slaughter": ingredients that come from a killed animal (meat, fish, shellfish, their fat, stock, extracts, gelatine, carmine, shellac).
- "secretion": ingredients that an animal produces (milk and everything made from it, eggs, honey, beeswax, lanolin).
- "unsure": ingredients that can come from animals or plants when the list does not say which.
- "unknown": words you do not understand well enough to say whether they are animal.
Copy the words as written on the label. Ignore "may contain" and trace statements. Plant products named after animal ones (coconut milk, cocoa butter, vegan cheese) are not animal. Leave a list empty when there is nothing.`;

const words = { type: Type.ARRAY, items: { type: Type.STRING } };

export const LABEL_READING_FIELDS = { slaughter: words, secretion: words, unsure: words, unknown: words };
export const LABEL_READING_KEYS = ["slaughter", "secretion", "unsure", "unknown"] as const;

/** The model's lists, or nothing when one is missing: an unanswered question is not "none". */
export function parseLabelReading(text: string, raw: Partial<Record<(typeof LABEL_READING_KEYS)[number], unknown>>): LabelReading | undefined {
  if (!LABEL_READING_KEYS.every((key) => Array.isArray(raw[key]))) return undefined;
  const list = (key: (typeof LABEL_READING_KEYS)[number]) =>
    (raw[key] as unknown[]).filter((word): word is string => typeof word === "string" && word.trim() !== "").map((word) => word.trim());
  return { text, slaughter: list("slaughter"), secretion: list("secretion"), unsure: list("unsure"), unknown: list("unknown") };
}

/**
 * Gemini refuses to copy the labels of some well-known products, with both Flash-Lite models. Asking for one
 * ingredient per element often works, but then it leaves some out, even tuna; the animal words
 * alone it does give (docs/decisions.md).
 */
export function refusedToCopy(response: GenerateResult): boolean {
  return !response.text?.trim() && response.candidates?.[0]?.finishReason === FinishReason.RECITATION;
}

export const LABEL_WORDS_PROMPT = `Look at the ingredient list on this product label. Do not copy the list. ${LABEL_READING_RULES}`;
export const LABEL_WORDS_SCHEMA = { type: Type.OBJECT, properties: LABEL_READING_FIELDS, required: [...LABEL_READING_KEYS] };
