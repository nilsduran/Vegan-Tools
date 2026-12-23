import { describe, expect, it, vi } from "vitest";
import { answerWithOpenRouter, toOpenRouter } from "./openrouter.js";

const list = { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "STRING" }, risk: { type: "STRING", enum: ["none"] } }, required: ["id"] } };
const request = { contents: [{ parts: [{ inlineData: { mimeType: "text/plain", data: Buffer.from("Carta").toString("base64") } }, { text: "Read it" }] }], generationConfig: { responseSchema: list } };

describe("a Gemini request answered through OpenRouter", () => {
  it("keeps the instructions and asks for the same format, without data collection", () => {
    const { body } = toOpenRouter("maker/model", request);
    expect(body.messages[0]!.content).toEqual([{ type: "text", text: "FILE:\nCarta" }, { type: "text", text: "Read it" }]);
    expect(body.provider.data_collection).toBe("deny");
    expect(body.response_format!.json_schema.schema).toMatchObject({
      properties: { list: { type: "array", items: { required: ["id", "risk"], properties: { risk: { anyOf: [{ type: "string", enum: ["none"] }, { type: "null" }] } } } } },
    });
  });

  it("gives the answer back in Gemini's shape", async () => {
    const send = vi.fn(async () => Response.json({ choices: [{ message: { content: '{"list":[{"id":"1","risk":null}]}' } }], usage: { prompt_tokens: 5, completion_tokens: 7, cost: 0.01 } }));
    const { response, costUsd } = await answerWithOpenRouter("maker/model", request, "key", send as never);
    const body = (await response.json()) as { candidates: Array<{ content: { parts: Array<{ text: string }> } }> };
    expect(body.candidates[0]!.content.parts[0]!.text).toBe('[{"id":"1"}]');
    expect(costUsd).toBe(0.01);
  });
});
