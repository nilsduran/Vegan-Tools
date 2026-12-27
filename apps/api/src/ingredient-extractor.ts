/**
 * @file ingredient-extractor.ts
 * @description Vision AI service using Gemini to copy the ingredient list of a product
 * label from its photo, and to say which of the ingredients are animal.
 */

import { GoogleGenAI, Type, type Part } from "@google/genai";
import type { LabelReading } from "@vegan-tools/domain";
import { generateWithFallback } from "./gemini.js";
import { SCAN_MODELS } from "./gemini-models.js";
import { LABEL_READING_FIELDS, LABEL_READING_KEYS, LABEL_READING_RULES, parseLabelReading, refusedToCopy } from "./label-reading.js";
import { parseJsonObject } from "./universal-analyzer.js";

export interface IngredientImage {
  mimetype: string;
  buffer: Buffer;
}

export interface ExtractedLabel {
  ingredientsText: string;
  labelReading?: LabelReading;
}

export interface IngredientExtractor {
  extract(image: IngredientImage): Promise<ExtractedLabel>;
}

export class GeminiIngredientExtractor implements IngredientExtractor {
  async extract(image: IngredientImage): Promise<ExtractedLabel> {
    return this.read({ inlineData: { mimeType: image.mimetype, data: image.buffer.toString("base64") } });
  }

  /** The label as a photo; the evaluation (scripts/eval-labels.ts) also sends it as text. */
  async read(label: Part): Promise<ExtractedLabel> {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error(
        "Ingredient photo reading is not configured. You can still type or paste the label.",
      );
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const response = await generateWithFallback(
      ai,
      {
        contents: [{
          parts: [
            label,
            {
              text:
                "Transcribe the ingredient list from this product label exactly in \"ingredientsText\". " +
                "Include any 'may contain' or trace statement. " +
                "Do not translate, explain or invent unreadable words; leave it empty if there is no list.\n\n" +
                LABEL_READING_RULES,
            },
          ],
        }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: { ingredientsText: { type: Type.STRING }, ...LABEL_READING_FIELDS },
            required: ["ingredientsText", ...LABEL_READING_KEYS],
          },
          temperature: 0,
        },
      },
      {
        feature: "label",
        models: SCAN_MODELS,
        // The route gives up after 30 s.
        budgetMs: 29_000,
        attemptTimeoutMs: 25_000,
        hedgeAfterMs: 8_000,
      },
    );

    // This reads the photo of a product already found by its barcode.
    if (refusedToCopy(response)) throw new Error("This label could not be read in full. Type the ingredients.");
    const answer = parseJsonObject(response.text);
    const text = typeof answer?.ingredientsText === "string" ? answer.ingredientsText.trim() : "";
    if (!answer || !text) throw new Error("No readable ingredient list was found in the photo.");
    return { ingredientsText: text, labelReading: parseLabelReading(text, answer) };
  }
}
