/**
 * @file dish-reports.ts
 * @description Reports that a dish is wrongly classified, for someone to review (docs/dish-reports.md).
 *
 * Unlike a correction (community-edits.ts), a report needs no account and changes nothing on the menu.
 * It says nothing about who sent it.
 */

import type { DietVerdict } from "@vegan-tools/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "./supabase.js";

/** For everyone together: without accounts, it is what keeps a script from filling the database. */
export const DAILY_REPORT_LIMIT = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface DishReport {
  placeId?: string;
  placeName: string;
  menuId: string;
  menuUrl?: string;
  section: string;
  dish: string;
  /** What the app was showing. */
  verdict: DietVerdict;
  note?: string;
}

export interface DishReportStore {
  /** False when the day's limit has been reached. Throws when it could not be saved. */
  add(report: DishReport): Promise<boolean>;
}

export class MemoryDishReportStore implements DishReportStore {
  readonly reports: Array<DishReport & { createdAt: number }> = [];

  async add(report: DishReport) {
    const since = Date.now() - DAY_MS;
    if (this.reports.filter(({ createdAt }) => createdAt >= since).length >= DAILY_REPORT_LIMIT) return false;
    this.reports.push({ ...report, createdAt: Date.now() });
    return true;
  }
}

export class SupabaseDishReportStore implements DishReportStore {
  constructor(private readonly client: SupabaseClient) {}

  async add(report: DishReport) {
    const { data, error: readError } = await this.client
      .from("dish_reports")
      .select("id")
      .gte("created_at", new Date(Date.now() - DAY_MS).toISOString())
      .limit(DAILY_REPORT_LIMIT);
    if (readError) throw new Error(`Dish reports could not be counted: ${readError.message}`);
    if (data.length >= DAILY_REPORT_LIMIT) return false;

    const { error } = await this.client.from("dish_reports").insert({
      place_id: report.placeId ?? null,
      place_name: report.placeName,
      menu_id: report.menuId,
      menu_url: report.menuUrl ?? null,
      section: report.section,
      dish: report.dish,
      verdict: report.verdict,
      note: report.note ?? null,
    });
    if (error) throw new Error(`Dish report could not be saved: ${error.message}`);
    return true;
  }
}

export function createDishReportStore(): DishReportStore {
  const client = getSupabaseClient();
  return client ? new SupabaseDishReportStore(client) : new MemoryDishReportStore();
}
