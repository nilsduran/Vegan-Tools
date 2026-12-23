/**
 * @file openrouter.ts
 * @description Answers a Gemini request with a model of another maker, through OpenRouter:
 * same instructions and same answer format. Only for comparing models (eval-models.ts).
 */

interface GeminiPart { text?: string; inlineData?: { mimeType: string; data: string } }
interface GeminiSchema {
  type?: string; enum?: string[]; items?: GeminiSchema;
  properties?: Record<string, GeminiSchema>; required?: string[];
}
export interface GeminiRequest {
  contents: Array<{ parts: GeminiPart[] }>;
  generationConfig?: { responseSchema?: GeminiSchema };
}

/** Strict JSON Schema: every property is required, and the optional ones may be null. */
export function strictSchema(schema: GeminiSchema, optional = false): Record<string, unknown> {
  const type = schema.type?.toLowerCase();
  const result: Record<string, unknown> = { type };
  if (schema.enum) result.enum = schema.enum;
  if (schema.items) result.items = strictSchema(schema.items);
  if (schema.properties) {
    result.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([name, value]) => [name, strictSchema(value, !schema.required?.includes(name))]),
    );
    result.required = Object.keys(schema.properties);
    result.additionalProperties = false;
  }
  if (optional) return { anyOf: [result, { type: "null" }] };
  return result;
}

export function withoutNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== null).map(([key, entry]) => [key, withoutNulls(entry)]));
}

export function toOpenRouter(model: string, request: GeminiRequest, effort = "low") {
  const content = request.contents.flatMap((message) => message.parts).map(({ text, inlineData }) => {
    if (!inlineData) return { type: "text", text: text ?? "" };
    const { mimeType, data } = inlineData;
    if (mimeType.startsWith("text/")) return { type: "text", text: `FILE:\n${Buffer.from(data, "base64").toString("utf8")}` };
    const url = `data:${mimeType};base64,${data}`;
    return mimeType === "application/pdf"
      ? { type: "file", file: { filename: "menu.pdf", file_data: url } }
      : { type: "image_url", image_url: { url } };
  });
  const schema = request.generationConfig?.responseSchema;
  // Other makers want an object at the top, not a list.
  const isList = schema?.type?.toUpperCase() === "ARRAY";
  const root = isList ? { type: "OBJECT", properties: { list: schema! }, required: ["list"] } : schema;
  const body = {
    model,
    messages: [{ role: "user", content }],
    reasoning: { effort },
    usage: { include: true },
    // OpenRouter sets aside the price of the longest possible answer.
    max_tokens: 16_000,
    // Only providers that do not keep the data or train on it.
    provider: { data_collection: "deny", require_parameters: Boolean(root) },
    ...(root && { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: strictSchema(root) } } }),
  };
  return { body, isList, hasSchema: Boolean(root) };
}

export async function answerWithOpenRouter(model: string, request: GeminiRequest, key: string, send: typeof fetch, effort?: string) {
  const { body, isList, hasSchema } = toOpenRouter(model, request, effort);
  const response = await send("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) return { response, costUsd: 0 };
  const answer = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  let text = answer.choices?.[0]?.message?.content ?? "";
  if (hasSchema) {
    const parsed = withoutNulls(JSON.parse(text)) as { list?: unknown };
    text = JSON.stringify(isList ? parsed.list : parsed);
  }
  const usageMetadata = { promptTokenCount: answer.usage?.prompt_tokens, candidatesTokenCount: answer.usage?.completion_tokens };
  return {
    response: Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }], usageMetadata }),
    costUsd: answer.usage?.cost ?? 0,
  };
}
