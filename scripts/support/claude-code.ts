/**
 * @file claude-code.ts
 * @description Answers a Gemini request with a Claude model through Claude Code (`claude -p`), which
 * uses the plan of whoever is signed in on this computer. Only for scripts run by hand: a plan
 * cannot be used by a server that answers other people.
 */

import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { toOpenRouter, withoutNulls, type GeminiRequest } from "./openrouter.js";

interface ClaudeResult {
  type: string; subtype?: string; is_error?: boolean; result?: string; structured_output?: unknown; total_cost_usd?: number;
  rate_limit_info?: { unifiedWindows?: { five_hour?: { utilization?: number } } };
  usage?: { input_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number };
}
type Run = (args: string[], input: string) => Promise<string>;

/** The same question as a Claude message, with the format the answer must have. */
export function toClaude(model: string, request: GeminiRequest) {
  const { body, isList } = toOpenRouter(model, request);
  const content = body.messages[0]!.content.map((part) => {
    if (part.type === "text") return part;
    const url = "image_url" in part ? part.image_url!.url : (part as { file: { file_data: string } }).file.file_data;
    const [, media_type, data] = url.match(/^data:([^;]+);base64,(.*)$/s)!;
    return { type: media_type === "application/pdf" ? "document" : "image", source: { type: "base64", media_type, data } };
  });
  return { content, isList, schema: body.response_format?.json_schema.schema };
}

/** Without the variables of the session that runs the script, nor an API key, which would be charged apart. */
function ownEnvironment() {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|ANTHROPIC)/.test(name)));
}

const runClaude: Run = (args, input) => new Promise((done, fail) => {
  // From an empty place, so that it does not read this project's instructions.
  const child = spawn("claude", args, { cwd: tmpdir(), env: ownEnvironment(), windowsHide: true });
  let out = "";
  let err = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => (out += chunk));
  child.stderr.setEncoding("utf8").on("data", (chunk) => (err += chunk));
  child.on("error", fail).on("close", () => (out ? done(out) : fail(new Error(err.slice(0, 300) || "claude gave no answer"))));
  child.stdin.end(input);
});

export interface ClaudeAnswer {
  response: Response;
  costUsd: number;
  /** Part of the plan's five-hour limit already used, from 0 to 1. */
  planUsed?: number;
}
const inProgress = new Map<string, Promise<ClaudeAnswer>>();

/** The app asks a second time when an answer is slow, as Claude Code's are: whoever repeats a question waits for the first one. */
export async function answerWithClaude(model: string, request: GeminiRequest, effort = "medium", run: Run = runClaude): Promise<ClaudeAnswer> {
  const key = JSON.stringify([model, effort, request]);
  const asked = inProgress.get(key) ?? ask(model, request, effort, run).finally(() => inProgress.delete(key));
  inProgress.set(key, asked);
  const answer = await asked;
  return { ...answer, response: answer.response.clone() };
}

async function ask(model: string, request: GeminiRequest, effort: string, run: Run): Promise<ClaudeAnswer> {
  const { content, isList, schema } = toClaude(model, request);
  const output = await run([
    "-p", "--model", model, "--effort", effort, "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence",
    "--system-prompt", "You read menus and labels for an app. Answer only with the data asked for.",
    "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
    ...(schema ? ["--json-schema", JSON.stringify(schema)] : []),
  ], `${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`);
  const lines = output.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line) as ClaudeResult);
  const answer = lines.find((line) => line.type === "result");
  const planUsed = lines.findLast((line) => line.type === "rate_limit_event")?.rate_limit_info?.unifiedWindows?.five_hour?.utilization;
  if (!answer || answer.is_error || (schema && !answer.structured_output)) {
    return { response: new Response(`${answer?.subtype ?? "no answer"}: ${answer?.result ?? output.slice(-300)}`, { status: 400 }), costUsd: answer?.total_cost_usd ?? 0, planUsed };
  }
  const data = withoutNulls(answer.structured_output) as { list?: unknown };
  const text = schema ? JSON.stringify(isList ? data.list : data) : answer.result ?? "";
  const usage = answer.usage ?? {};
  const usageMetadata = {
    promptTokenCount: (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
    candidatesTokenCount: usage.output_tokens,
  };
  const body = { candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }], usageMetadata };
  return { response: Response.json(body), costUsd: answer.total_cost_usd ?? 0, planUsed };
}
