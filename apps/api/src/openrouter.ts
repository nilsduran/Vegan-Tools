/**
 * @file openrouter.ts
 * @description One streamed answer from a model at OpenRouter. Its cost counts towards the same
 * daily limit as Gemini's (gemini-budget.ts).
 */

import { geminiBudget, type TokenUsage } from "./gemini-budget.js";
import { usageCounters } from "./usage-counters.js";

export type ChatPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface ChatRequest {
  /** Name for the usage counters. */
  feature: string;
  model: string;
  content: string | ChatPart[];
  json?: boolean;
  maxTokens: number;
  timeoutMs: number;
  /** Gets the answer so far each time it grows. */
  onText?: (text: string) => void;
}

/**
 * Who runs the model. Only companies that do not keep what they are sent, as the privacy text
 * promises; the first ones read photos well with DeepSeek, and the price limit is the one that gemini-budget.ts counts with.
 */
const PROVIDER = {
  data_collection: "deny",
  zdr: true,
  order: ["parasail", "together", "hyperbolic"],
  max_price: { prompt: 0.15, completion: 0.6 },
};

interface StreamChunk {
  choices?: Array<{ delta?: { content?: string | null }; finish_reason?: string | null }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
}

/** The whole answer. Throws when it was cut short: half a menu is not a menu. */
export async function chat(request: ChatRequest): Promise<string> {
  const reservation = await geminiBudget.reserve(request.model);
  let usage: TokenUsage | undefined;
  let accepted = false;
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(request.timeoutMs),
      headers: { "content-type": "application/json", Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
      body: JSON.stringify({
        model: request.model,
        messages: [{ role: "user", content: request.content }],
        temperature: 0,
        max_tokens: request.maxTokens,
        reasoning: { enabled: false },
        stream: true,
        usage: { include: true },
        provider: PROVIDER,
        ...(request.json && { response_format: { type: "json_object" } }),
      }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`OpenRouter ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }
    accepted = true;

    let text = "";
    let ending: string | undefined;
    for await (const chunk of chunksOf(response.body)) {
      if (chunk.error) throw new Error(`OpenRouter: ${chunk.error.message ?? "the answer broke"}`);
      if (chunk.usage) {
        usage = { promptTokenCount: chunk.usage.prompt_tokens, candidatesTokenCount: chunk.usage.completion_tokens };
      }
      const choice = chunk.choices?.[0];
      ending = choice?.finish_reason ?? ending;
      if (choice?.delta?.content) {
        text += choice.delta.content;
        request.onText?.(text);
      }
    }
    if (ending !== "stop") throw new Error(`OpenRouter: the answer was cut short (${ending ?? "no ending"})`);
    reservation.settle(usage);
    usageCounters.increment(`openrouter.${request.feature}.calls`);
    usageCounters.increment(`openrouter.${request.feature}.tokens`, (usage?.promptTokenCount ?? 0) + (usage?.candidatesTokenCount ?? 0));
    return text;
  } catch (error) {
    if (usage) reservation.settle(usage);
    else if (accepted) reservation.abandon();
    else reservation.release();
    throw error;
  }
}

async function* chunksOf(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamChunk> {
  const decoder = new TextDecoder();
  let pending = "";
  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(bytes, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data && data !== "[DONE]") yield JSON.parse(data) as StreamChunk;
    }
  }
}
