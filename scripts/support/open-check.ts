/**
 * @file open-check.ts
 * @description "Is this restaurant still open?" with Gemini and Google Search grounding, for
 * scripts/preanalyze-menus.ts. Directories and OpenStreetMap go stale (Rasoterra closed in
 * 2026 and JustVeg still listed it), so this is the second opinion before spending an analysis.
 *
 * The answer only counts as "closed" when it cites at least one web source: an ungrounded
 * "closed" is treated as unknown, because a wrongly dropped restaurant is worse than a
 * wasted analysis.
 */

import { GoogleGenAI } from "@google/genai";

export type OpenStatus = "open" | "closed" | "unknown";

export interface OpenCheck {
  status: OpenStatus;
  /** One sentence from the model, in Catalan. */
  evidence: string;
  sources: string[];
}

const UNKNOWN: OpenCheck = { status: "unknown", evidence: "", sources: [] };

/** Reads the model's JSON (it may come inside a code fence) and applies the grounding rule. */
export function parseOpenCheck(text: string | undefined, sources: string[]): OpenCheck {
  const raw = text?.match(/\{[\s\S]*\}/)?.[0];
  if (!raw) return UNKNOWN;
  try {
    const parsed = JSON.parse(raw) as { status?: string; evidence?: string };
    const evidence = String(parsed.evidence ?? "").slice(0, 300);
    if (parsed.status === "closed") {
      return sources.length > 0 ? { status: "closed", evidence, sources } : { status: "unknown", evidence: `Sense fonts: ${evidence}`, sources };
    }
    if (parsed.status === "open") return { status: "open", evidence, sources };
  } catch {
    // fall through
  }
  return UNKNOWN;
}

export class QuotaExhaustedError extends Error {}

export function createOpenChecker(apiKey: string, models: string[]) {
  const ai = new GoogleGenAI({ apiKey });

  return async function checkStillOpen(name: string, address: string, today: string): Promise<OpenCheck> {
    const prompt = `Today is ${today}. Is the restaurant "${name}"${address ? ` (${address}, Barcelona)` : " in Barcelona"} still operating, or has it permanently closed, moved or been replaced?
Search the web (Google Maps, the restaurant's own site, news such as Time Out or Ara) and judge from sources dated recently.
Answer with ONLY this JSON, no other text:
{"status": "open" | "closed" | "unknown", "evidence": "<one sentence in Catalan naming the source and its date>"}
Use "closed" only if a source says it closed permanently or moved. Use "unknown" if you find nothing recent. A temporary closure or holiday is "open".`;

    let lastError: unknown;
    for (const model of models) {
      try {
        const response = await ai.models.generateContent({ model, contents: [prompt], config: { tools: [{ googleSearch: {} }], temperature: 0 } });
        const sources = [
          ...new Set(
            response.candidates?.flatMap((candidate) =>
              candidate.groundingMetadata?.groundingChunks?.flatMap((chunk) => (chunk.web?.uri ? [chunk.web.uri] : [])) ?? [],
            ) ?? [],
          ),
        ];
        return parseOpenCheck(response.text, sources);
      } catch (error) {
        lastError = error;
        if ((error as { status?: number }).status === 429) throw new QuotaExhaustedError("Gemini quota exhausted (429).");
      }
    }
    throw lastError;
  };
}
