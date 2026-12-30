import { afterEach, describe, expect, it, vi } from "vitest";
import { judgeIngredients } from "./ingredient-judge.js";
import { usageCounters } from "./usage-counters.js";

describe("judgeIngredients", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("fails when Decision 2 gives no answer, so that no vegan claim or label fills the gap", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ answers: {} }))));
    await expect(judgeIngredients("sugar, salt", { assurance: "label_based", verifiedVeganClaim: true })).rejects.toThrow();
    expect(Object.keys(usageCounters.peek()).some((key) => key.endsWith("|scanner.judge.failed"))).toBe(true);
  });
});
