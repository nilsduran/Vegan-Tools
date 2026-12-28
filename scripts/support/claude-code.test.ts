import { describe, expect, it, vi } from "vitest";
import { answerWithClaude, toClaude } from "./claude-code.js";

const list = { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "STRING" }, risk: { type: "STRING" } }, required: ["id"] } };
const request = { contents: [{ parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }, { text: "Read it" }] }], generationConfig: { responseSchema: list } };

describe("a Gemini request answered through Claude Code", () => {
  it("sends pictures and instructions as a Claude message", () => {
    expect(toClaude("claude-x", request).content).toEqual([
      { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } },
      { type: "text", text: "Read it" },
    ]);
  });

  it("gives the answer back in Gemini's shape", async () => {
    const run = vi.fn(async () => `{"type":"system"}\n{"type":"rate_limit_event","rate_limit_info":{"unifiedWindows":{"five_hour":{"utilization":0.4}}}}\n{"type":"result","structured_output":{"list":[{"id":"1","risk":null}]},"total_cost_usd":0.01,"usage":{"output_tokens":7}}\n`);
    const { response, costUsd, planUsed } = await answerWithClaude("claude-x", request, "medium", run);
    const body = (await response.json()) as { candidates: Array<{ content: { parts: Array<{ text: string }> } }> };
    expect(body.candidates[0]!.content.parts[0]!.text).toBe('[{"id":"1"}]');
    expect(costUsd).toBe(0.01);
    expect(planUsed).toBe(0.4);
  });

  it("does not take a failed answer for a menu", async () => {
    const { response } = await answerWithClaude("claude-x", request, "medium", async () => '{"type":"result","is_error":true,"result":"limit reached"}');
    expect(response.ok).toBe(false);
  });
});
