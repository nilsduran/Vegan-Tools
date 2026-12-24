import { afterEach, describe, expect, it, vi } from "vitest";
import { COST_METRIC, costMicroUsd, DailyLimitError, dailyLimitMicroUsd, GeminiBudget } from "./gemini-budget.js";
import { generateWithFallback } from "./gemini.js";

const LITE = "gemini-3.5-flash-lite";
/** 0.01 dollars. */
const CENT = { promptTokenCount: 0, candidatesTokenCount: 4_000 };

function setup(limitUsd: string | undefined, saved?: number | "down") {
  const counters = { increment: vi.fn(), flush: vi.fn(async () => true) };
  const read = vi.fn(async () =>
    saved === "down" ? { data: null, error: { message: "down" } } : { data: saved ? { count: saved } : null, error: null });
  const query = { select: () => query, eq: () => query, abortSignal: () => query, maybeSingle: read };
  const client = saved === undefined ? null : ({ from: () => query } as never);
  return { budget: new GeminiBudget(client, counters, () => dailyLimitMicroUsd(limitUsd)), counters, read };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GeminiBudget", () => {
  it("prices thinking as output, and an unknown model as the most expensive", () => {
    expect(costMicroUsd(LITE, { promptTokenCount: 1_000, candidatesTokenCount: 100, thoughtsTokenCount: 100 })).toBe(800);
    expect(costMicroUsd("gemini-9-flash", { promptTokenCount: 1_000 })).toBe(1_500);
  });

  it("reads the limit, and allows nothing when it makes no sense", () => {
    expect(dailyLimitMicroUsd("")).toBeUndefined();
    expect(dailyLimitMicroUsd("0,05")).toBe(50_000);
    expect(dailyLimitMicroUsd("five")).toBe(0);
  });

  it("stops when the day's money is spent and starts again the next day", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-22T10:00:00Z") });
    const { budget, counters } = setup("0.02");
    (await budget.reserve(LITE)).settle(CENT);
    (await budget.reserve(LITE)).settle(CENT);
    expect(counters.increment).toHaveBeenCalledWith(COST_METRIC, 10_000);
    expect(counters.flush).toHaveBeenCalledTimes(2);
    await expect(budget.reserve(LITE)).rejects.toBeInstanceOf(DailyLimitError);
    vi.setSystemTime(new Date("2026-12-23T00:00:01Z"));
    await expect(budget.reserve(LITE)).resolves.toBeDefined();
  });

  it("remembers what was spent before a restart", async () => {
    const { budget, read } = setup("0.02", 20_000);
    await expect(budget.reserve(LITE)).rejects.toBeInstanceOf(DailyLimitError);
    await expect(budget.reserve(LITE)).rejects.toBeInstanceOf(DailyLimitError);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("keeps working, and counting, when the saved cost cannot be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { budget } = setup("0.01", "down");
    (await budget.reserve(LITE)).settle(CENT);
    await expect(budget.reserve(LITE)).rejects.toBeInstanceOf(DailyLimitError);
  });

  it("counts calls in progress and abandoned ones, but not refused ones", async () => {
    const { budget } = setup("0.008");
    const refused = await budget.reserve(LITE);
    await expect(budget.reserve(LITE)).rejects.toBeInstanceOf(DailyLimitError);
    refused.release();
    (await budget.reserve(LITE)).abandon();
    await expect(budget.reserve(LITE)).rejects.toBeInstanceOf(DailyLimitError);
  });

  it("lets the safety review of a menu through, and counts it", async () => {
    const { budget, counters } = setup("0.01");
    (await budget.reserve(LITE)).settle(CENT);
    (await budget.reserve(LITE, true)).settle(CENT);
    expect(counters.increment).toHaveBeenCalledTimes(2);
    await expect(budget.reserve(LITE)).rejects.toBeInstanceOf(DailyLimitError);
  });

  it("has no limit without the variable", async () => {
    const { budget } = setup(undefined);
    for (let call = 0; call < 50; call += 1) (await budget.reserve(LITE)).settle(CENT);
    await expect(budget.reserve(LITE)).resolves.toBeDefined();
  });

  it("does not ask any model once the limit is reached", async () => {
    vi.stubEnv("GEMINI_DAILY_BUDGET_USD", "0");
    const generateContent = vi.fn();
    const answer = generateWithFallback({ models: { generateContent } } as never, { contents: ["hi"] }, {
      feature: "test", models: ["first", "second"], budgetMs: 5_000, attemptTimeoutMs: 5_000, hedgeAfterMs: 1_000, tryNextOnAnyError: true,
    });
    await expect(answer).rejects.toBeInstanceOf(DailyLimitError);
    expect(generateContent).not.toHaveBeenCalled();
  });
});
