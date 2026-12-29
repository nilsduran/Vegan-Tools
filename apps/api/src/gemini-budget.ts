/**
 * @file gemini-budget.ts
 * @description A daily spending limit for Gemini and OpenRouter (`GEMINI_DAILY_BUDGET_USD`), so that a busy
 * day, a bug or somebody abusing the API cannot use up the prepaid balance.
 *
 * The cost is worked out from the tokens of each answer and kept in the usage counters, so it
 * survives the restarts of a free server. Without the variable there is no limit: that is the
 * case of a key from a project without billing, which cannot spend anything.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "./supabase.js";
import { usageCounters, type UsageCounters } from "./usage-counters.js";

export const DAILY_LIMIT_MESSAGE = "Automatic recognition has reached today's limit. Try again tomorrow.";
export const COST_METRIC = "gemini.cost_microusd";

export class DailyLimitError extends Error {
  constructor() {
    super(DAILY_LIMIT_MESSAGE);
    this.name = "DailyLimitError";
  }
}

export interface TokenUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

/**
 * Dollars per million tokens, which is also millionths of a dollar per token.
 * From ai.google.dev/gemini-api/docs/pricing, December 2026, with the prices of January 2027.
 */
const PRICES: Array<{ model: RegExp; input: number; output: number }> = [
  { model: /^gemini-3\.1-flash-lite/, input: 0.25, output: 1.5 },
  { model: /^gemini-3\.5-flash-lite/, input: 0.3, output: 2.5 },
  { model: /^gemini-decision-2/, input: 0.1, output: 0 },
  // The most that openrouter.ts accepts to pay for them.
  { model: /^(deepseek|openai)\//, input: 0.15, output: 0.6 },
];
/** Flash models, and any model not listed: better to stop early than to overspend. */
const HIGHEST_PRICE = { input: 1.5, output: 7.5 };

export function costMicroUsd(model: string, usage: TokenUsage): number {
  const price = PRICES.find((entry) => entry.model.test(model)) ?? HIGHEST_PRICE;
  const written = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  return Math.ceil((usage.promptTokenCount ?? 0) * price.input + written * price.output);
}

/** What a call is taken to cost until its answer says so. */
const TYPICAL_CALL: TokenUsage = { promptTokenCount: 2_000, candidatesTokenCount: 3_000 };

/** The limit in millionths of a dollar. A value that cannot be read allows nothing. */
export function dailyLimitMicroUsd(value = process.env.GEMINI_DAILY_BUDGET_USD): number | undefined {
  if (!value?.trim()) return undefined;
  const dollars = Number(value.trim().replace(",", "."));
  return Number.isFinite(dollars) && dollars > 0 ? dollars * 1_000_000 : 0;
}

export interface Reservation {
  /** The call was answered: count its tokens. */
  settle(usage: TokenUsage | undefined): void;
  /** The call was refused: it costs nothing. */
  release(): void;
  /** The call was abandoned half way, and Google may charge it: count the typical cost. */
  abandon(): void;
}

export class GeminiBudget {
  private day = "";
  private spent = 0;
  private reserved = 0;
  private loading: Promise<void> | undefined;

  constructor(
    private readonly client: SupabaseClient | null,
    private readonly counters: Pick<UsageCounters, "increment" | "flush">,
    private readonly limit: () => number | undefined = dailyLimitMicroUsd,
  ) {}

  /**
   * Throws `DailyLimitError` when today's money is spent. `evenOverLimit` is for a call that
   * must not be left out once the previous one is paid; it is counted all the same.
   */
  async reserve(model: string, evenOverLimit = false): Promise<Reservation> {
    const limit = this.limit();
    if (limit !== undefined) {
      await this.loadToday();
      if (!evenOverLimit && this.spent + this.reserved >= limit) throw new DailyLimitError();
    }
    const estimate = costMicroUsd(model, TYPICAL_CALL);
    this.reserved += estimate;
    let open = true;
    const close = (cost: number) => {
      if (!open) return;
      open = false;
      this.reserved -= estimate;
      if (cost <= 0) return;
      this.spent += cost;
      this.counters.increment(COST_METRIC, cost);
      // Saved at once: a free server can be stopped at any moment.
      if (limit !== undefined) void this.counters.flush();
    };
    return {
      settle: (usage) => close(usage ? costMicroUsd(model, usage) : estimate),
      release: () => close(0),
      abandon: () => close(estimate),
    };
  }

  private loadToday(): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    if (this.day !== today) {
      this.day = today;
      this.spent = 0;
      this.loading = this.readSpent(today);
    }
    return this.loading ?? Promise.resolve();
  }

  /** What was spent before this process started. If it cannot be read, the count starts at zero. */
  private async readSpent(day: string): Promise<void> {
    if (!this.client) return;
    try {
      const { data, error } = await this.client
        .from("usage_counters")
        .select("count")
        .eq("day", day)
        .eq("metric", COST_METRIC)
        .abortSignal(AbortSignal.timeout(5_000))
        .maybeSingle();
      if (error) throw new Error(error.message);
      this.spent += Number(data?.count ?? 0);
    } catch (error) {
      console.warn("Today's Gemini cost could not be read; counting from zero.", error);
    }
  }
}

export const geminiBudget = new GeminiBudget(getSupabaseClient(), usageCounters);
