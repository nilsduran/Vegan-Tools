import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateWithFallback, type GenerateOptions } from "./gemini.js";

type Reply = { after: number; text?: string; error?: string };

/** A provider where each model has its scripted replies; a cancelled call rejects at once. */
function provider(script: Record<string, Reply[]>) {
  const calls: string[] = [];
  const signals: Record<string, AbortSignal> = {};
  const generateContent = vi.fn(({ model, config }: { model: string; config: { abortSignal: AbortSignal } }) => {
    calls.push(model);
    signals[model] = config.abortSignal;
    const reply = script[model]?.shift() ?? { after: 0, error: "404 not found" };
    return new Promise((resolve, reject) => {
      setTimeout(() => (reply.error ? reject(new Error(reply.error)) : resolve({ text: reply.text })), reply.after);
      config.abortSignal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
  });
  return { ai: { models: { generateContent } } as never, calls, signals };
}

const options: GenerateOptions = {
  feature: "test",
  models: ["first", "second"],
  budgetMs: 45_000,
  attemptTimeoutMs: 25_000,
  hedgeAfterMs: 8_000,
};
const ask = (ai: never, extra: Partial<GenerateOptions> = {}) =>
  generateWithFallback(ai, { contents: ["hi"] }, { ...options, ...extra }).then(
    (response) => response.text,
    (error: Error) => `error: ${error.message}`,
  );

describe("generateWithFallback", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("asks only one model when it answers", async () => {
    const { ai, calls } = provider({ first: [{ after: 2_000, text: "ok" }] });
    const answer = ask(ai);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await answer).toBe("ok");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toEqual(["first"]);
  });

  it("goes straight to the next model when out of quota", async () => {
    const { ai, calls } = provider({
      first: [{ after: 100, error: "429 RESOURCE_EXHAUSTED" }],
      second: [{ after: 100, text: "ok" }],
    });
    const answer = ask(ai);
    await vi.advanceTimersByTimeAsync(200);
    expect(await answer).toBe("ok");
    expect(calls).toEqual(["first", "second"]);
  });

  it("tries a briefly busy model once more", async () => {
    const { ai, calls } = provider({ first: [{ after: 500, error: "503 UNAVAILABLE" }, { after: 500, text: "ok" }] });
    const answer = ask(ai);
    await vi.advanceTimersByTimeAsync(1_800);
    expect(await answer).toBe("ok");
    expect(calls).toEqual(["first", "first"]);
  });

  it("starts the next model when one is slow, and cancels the loser", async () => {
    const { ai, signals } = provider({ first: [{ after: 24_000, text: "slow" }], second: [{ after: 2_000, text: "ok" }] });
    const answer = ask(ai);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await answer).toBe("ok");
    expect(signals.first?.aborted).toBe(true);
  });

  it("still accepts the slow model when the next one fails", async () => {
    const { ai } = provider({ first: [{ after: 15_000, text: "slow" }], second: [{ after: 500, error: "429" }] });
    const answer = ask(ai);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await answer).toBe("slow");
  });

  it("stops at an error another model would repeat, unless told otherwise", async () => {
    const script = () => ({ first: [{ after: 10, error: "400 bad request" }], second: [{ after: 10, text: "ok" }] });
    const strict = provider(script());
    const refused = ask(strict.ai);
    await vi.advanceTimersByTimeAsync(20);
    expect(await refused).toBe("error: 400 bad request");
    expect(strict.calls).toEqual(["first"]);

    const lenient = provider(script());
    const answer = ask(lenient.ai, { tryNextOnAnyError: true });
    await vi.advanceTimersByTimeAsync(20);
    expect(await answer).toBe("ok");
  });

  it("gives up when no model answers in time", async () => {
    // Real time: AbortSignal.timeout ignores fake timers.
    vi.useRealTimers();
    const { ai, calls } = provider({ first: [{ after: 5_000, text: "late" }], second: [{ after: 5_000, text: "late" }] });
    expect(await ask(ai, { attemptTimeoutMs: 40 })).toMatch(/^error: .*busy/);
    expect(calls).toEqual(["first", "second"]);
  });
});
