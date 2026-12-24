/**
 * @file usage-counters.ts
 * @description Aggregate daily counters for the beta: how many menus are read, how often
 * the menu cache answers, how many Gemini calls and tokens each feature uses, which routes
 * fail, and which tables reject what is written to them. Only counts: never user ids, locations, search terms or restaurant ids.
 *
 * Increments are kept in memory and written to Supabase (`usage_counters`) once a
 * minute and on shutdown, so a request never waits for them. Without Supabase they
 * stay in memory (tests, local development).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { onRejectedWrite } from "./database-fetch.js";
import { getSupabaseClient } from "./supabase.js";

const FLUSH_INTERVAL_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const REJECTED_WRITE = "db.rejected.";

export interface WritesHealth {
  ok: boolean;
  problem?: string;
  rejected?: Array<{ day: string; table: string; count: number }>;
}

const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export class UsageCounters {
  private pending = new Map<string, number>();
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly client: SupabaseClient | null) {}

  /** Adds `amount` to today's (UTC) counter for `metric`. */
  increment(metric: string, amount = 1): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const key = `${utcDay(Date.now())}|${metric}`;
    this.pending.set(key, (this.pending.get(key) ?? 0) + Math.round(amount));
    this.flushLater();
  }

  private flushLater(): void {
    if (!this.client || this.timer) return;
    this.timer = setTimeout(() => void this.flush(), FLUSH_INTERVAL_MS);
    this.timer.unref?.();
  }

  /** Counts not yet written, keyed by "day|metric" (used by tests). */
  peek(): Record<string, number> {
    return Object.fromEntries(this.pending);
  }

  /** Tells whether the database took every count. */
  async flush(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.client || this.pending.size === 0) return true;
    let written = true;
    const batch = this.pending;
    this.pending = new Map();
    for (const [key, amount] of batch) {
      const [day, metric] = key.split("|") as [string, string];
      const { error } = await this.client.rpc("increment_usage_counter", {
        p_day: day,
        p_metric: metric,
        p_amount: amount,
      });
      // Counters are best effort: put the count back and try again next time.
      if (error) {
        written = false;
        this.pending.set(key, (this.pending.get(key) ?? 0) + amount);
      }
    }
    if (!written) this.flushLater();
    return written;
  }

  countRejectedWrite(table: string): void {
    this.increment(REJECTED_WRITE + table);
  }

  /**
   * Whether what people write is being saved, for /health/writes. It writes a count of its own first:
   * if the counts cannot be written, finding no rejections would mean nothing.
   */
  async checkWrites(): Promise<WritesHealth> {
    if (!this.client) return { ok: false, problem: "There is no database: nothing is kept after a restart." };
    this.increment("health.writes");
    if (!(await this.flush())) return { ok: false, problem: "The usage counters cannot be written." };

    const { data, error } = await this.client
      .from("usage_counters")
      .select("day,metric,count")
      .gte("day", utcDay(Date.now() - DAY_MS))
      .like("metric", `${REJECTED_WRITE}%`);
    if (error) return { ok: false, problem: "The usage counters cannot be read." };
    if (data.length === 0) return { ok: true };
    return {
      ok: false,
      problem: "The database has rejected writes since yesterday.",
      rejected: data.map(({ day, metric, count }) => ({ day, table: metric.slice(REJECTED_WRITE.length), count })),
    };
  }
}

export const usageCounters = new UsageCounters(getSupabaseClient());
onRejectedWrite((table) => usageCounters.countRejectedWrite(table));

/** Records one Gemini call and its tokens for a feature (menu, website, label, feedback). */
export function recordGeminiCall(
  feature: string,
  response: { usageMetadata?: { totalTokenCount?: number } } | undefined,
): void {
  usageCounters.increment(`gemini.${feature}.calls`);
  usageCounters.increment(`gemini.${feature}.tokens`, response?.usageMetadata?.totalTokenCount ?? 0);
}
