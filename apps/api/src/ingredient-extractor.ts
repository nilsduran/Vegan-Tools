/**
 * @file ingredient-extractor.ts
 * @description Vision AI service using Gemini to extract raw ingredient text lists
 * from packaged food photos and product labels.
 */

import { GoogleGenAI } from "@google/genai";
import { generateWithFallback } from "./gemini.js";
import { SCAN_MODELS } from "./gemini-models.js";

export interface IngredientImage {
  mimetype: string;
  buffer: Buffer;
}

export interface IngredientExtractor {
  extract(image: IngredientImage): Promise<string>;
}

export class GeminiIngredientExtractor implements IngredientExtractor {
  async extract(image: IngredientImage): Promise<string> {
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
            { inlineData: { mimeType: image.mimetype, data: image.buffer.toString("base64") } },
            {
              text:
                "Transcribe the ingredient list from this product label exactly. " +
                "Include any 'may contain' or trace statement. Return plain text only. " +
                "Do not classify, translate, explain or invent unreadable words.",
            },
          ],
        }],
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

    const text = response.text?.trim();
    if (!text) throw new Error("No readable ingredient list was found in the photo.");
    return text;
  }
}
