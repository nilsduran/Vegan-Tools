import { LABEL_NOT_COPIED } from "@vegan-tools/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiIngredientExtractor } from "./ingredient-extractor.js";
import { finalizeScanAnswer, GeminiUniversalAnalyzer } from "./universal-analyzer.js";

const image = { mimetype: "image/jpeg", buffer: Buffer.from("x") };
const nothing = { slaughter: [], secretion: [], unsure: [], unknown: [] };
const refusal = { candidates: [{ finishReason: "RECITATION" }] };
const answer = (value: object) => ({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(value) }] }, finishReason: "STOP" }] });

/** Gemini gives these answers, in order; returns what it was asked. */
function gemini(...answers: object[]) {
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.stubEnv("GOOGLE_API_KEY", "");
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (_input: unknown, init?: RequestInit) => {
    asked.push(String(init?.body));
    return Response.json(answers[asked.length - 1]);
  });
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a label Gemini refuses to copy", () => {
  it("is asked again for the animal words only", async () => {
    const asked = gemini(refusal, answer({ ...nothing, secretion: ["LAIT en poudre", "miel"] }));
    const result = await new GeminiUniversalAnalyzer().analyzeImage(image, "ca");
    expect(result).toMatchObject({ subject: "ingredient_label", verdict: "vegetarian" });
    expect(result.reason).toContain("Milk");
    expect(result.ingredientsText).toBeUndefined();
    expect(asked).toHaveLength(2);
    expect(asked[1]).not.toContain("ingredientsText");
  });

  it("is never vegan: it says what to do instead", async () => {
    gemini(refusal, answer(nothing));
    expect(await new GeminiUniversalAnalyzer().analyzeImage(image, "ca")).toMatchObject({ verdict: "unknown", reason: LABEL_NOT_COPIED });
    gemini(refusal, refusal);
    await expect(new GeminiUniversalAnalyzer().analyzeImage(image, "ca")).rejects.toThrow(LABEL_NOT_COPIED);
  });

  it("does not ask again when the photo was read", async () => {
    const asked = gemini(answer({ ...nothing, subject: "ingredient_label", title: "", verdict: "unknown", reason: "", ingredientsText: "Wheat flour, butter, salt", secretion: ["butter"] }));
    expect((await new GeminiUniversalAnalyzer().analyzeImage(image, "en")).verdict).toBe("vegetarian");
    expect(asked).toHaveLength(1);
  });

  it("asks to type the ingredients when it is the photo of a product already found", async () => {
    gemini(refusal);
    await expect(new GeminiIngredientExtractor().extract(image)).rejects.toThrow("Type the ingredients.");
  });

  it("does not take the model's verdict for a label without its list", () => {
    const label = { subject: "ingredient_label", title: "Label", verdict: "vegan", reason: "model opinion" };
    expect(finalizeScanAnswer(label)).toMatchObject({ verdict: "unknown", reason: LABEL_NOT_COPIED });
    expect(finalizeScanAnswer({ ...label, ...nothing, slaughter: ["thon"] }).verdict).toBe("non_vegetarian");
  });
});
