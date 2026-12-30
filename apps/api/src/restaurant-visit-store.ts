/**
 * @file restaurant-visit-store.ts
 * @description Storage layer for user restaurant visits diary and Top 4 favorites.
 * Provides in-memory implementation for tests/offline and Supabase SDK implementation for cloud sync.
 */

import { randomUUID } from "node:crypto";
import type { RestaurantCandidate, RestaurantVisitLog } from "@vegan-tools/domain";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "./supabase.js";

export interface RestaurantVisitStore {
  getUserVisits(userId: string): Promise<RestaurantVisitLog[]>;
  saveVisit(visit: RestaurantVisitLog): Promise<RestaurantVisitLog>;
  deleteVisit(visitId: string, userId: string): Promise<boolean>;
  getUserTop4(userId: string): Promise<RestaurantCandidate[]>;
  saveUserTop4(userId: string, restaurants: RestaurantCandidate[]): Promise<void>;
  /** Deletes every visit and the Top 4 of this user. Throws if the store cannot confirm it. */
  deleteUserData(userId: string): Promise<number>;
  /** Puts or takes away this user's heart on a dish of a restaurant: one per person and dish. */
  setDishHeart(userId: string, restaurantId: string, dish: string, liked: boolean): Promise<void>;
  /** Hearts per dish of a restaurant, counted without saying who put them. */
  getRestaurantDishHearts(restaurantId: string): Promise<Record<string, number>>;
  /** The hearts this user has put. */
  getUserDishHearts(userId: string): Promise<DishHeartRef[]>;
  /** The dishes each person liked at this restaurant, for the reviews they wrote (public with the review). */
  getRestaurantLikedDishes(restaurantId: string): Promise<Record<string, string[]>>;
}

export interface DishHeartRef {
  restaurantId: string;
  dish: string;
}

interface DishHeart extends DishHeartRef {
  userId: string;
}

function heartKey(heart: Pick<DishHeart, "userId" | "restaurantId" | "dish">): string {
  return `${heart.userId}|${heart.restaurantId}|${heart.dish}`;
}

export class MemoryRestaurantVisitStore implements RestaurantVisitStore {
  // Map of userId -> RestaurantVisitLog[]
  private readonly visits = new Map<string, RestaurantVisitLog[]>();
  // Map of userId -> RestaurantCandidate[]
  private readonly top4 = new Map<string, RestaurantCandidate[]>();

  async getUserVisits(userId: string): Promise<RestaurantVisitLog[]> {
    const list = this.visits.get(userId) || [];
    return [...list].sort((a, b) => {
      const dateA = a.visitDate || a.createdAt;
      const dateB = b.visitDate || b.createdAt;
      return dateB.localeCompare(dateA);
    });
  }

  async saveVisit(visit: RestaurantVisitLog): Promise<RestaurantVisitLog> {
    const list = this.visits.get(visit.userId) || [];
    const existingIndex = list.findIndex(
      (v) =>
        v.id === visit.id ||
        (visit.visitDate && v.restaurantId === visit.restaurantId && v.visitDate === visit.visitDate),
    );

    const now = new Date().toISOString();
    const toSave: RestaurantVisitLog = {
      ...visit,
      createdAt: existingIndex >= 0 ? list[existingIndex]!.createdAt : (visit.createdAt || now),
      updatedAt: now,
    };

    if (existingIndex >= 0) {
      list[existingIndex] = toSave;
    } else {
      list.unshift(toSave);
    }

    this.visits.set(visit.userId, list);
    return toSave;
  }

  async deleteVisit(visitId: string, userId: string): Promise<boolean> {
    const list = this.visits.get(userId);
    if (!list) return false;

    const initialLength = list.length;
    const filtered = list.filter((v) => v.id !== visitId);
    this.visits.set(userId, filtered);
    return filtered.length < initialLength;
  }

  // Map of "userId|restaurantId|dish" -> heart
  private readonly hearts = new Map<string, DishHeart>();

  async setDishHeart(userId: string, restaurantId: string, dish: string, liked: boolean): Promise<void> {
    const heart: DishHeart = { userId, restaurantId, dish };
    if (liked) this.hearts.set(heartKey(heart), heart);
    else this.hearts.delete(heartKey(heart));
  }

  async getRestaurantDishHearts(restaurantId: string): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const heart of this.hearts.values()) {
      if (heart.restaurantId === restaurantId) counts[heart.dish] = (counts[heart.dish] ?? 0) + 1;
    }
    return counts;
  }

  async getRestaurantLikedDishes(restaurantId: string): Promise<Record<string, string[]>> {
    const byUser: Record<string, string[]> = {};
    for (const heart of this.hearts.values()) {
      if (heart.restaurantId !== restaurantId) continue;
      (byUser[heart.userId] ??= []).push(heart.dish);
    }
    return byUser;
  }

  async getUserDishHearts(userId: string): Promise<DishHeartRef[]> {
    return [...this.hearts.values()]
      .filter((heart) => heart.userId === userId)
      .map(({ restaurantId, dish }) => ({ restaurantId, dish }));
  }

  async getUserTop4(userId: string): Promise<RestaurantCandidate[]> {
    return this.top4.get(userId) || [];
  }

  async saveUserTop4(userId: string, restaurants: RestaurantCandidate[]): Promise<void> {
    this.top4.set(userId, restaurants.slice(0, 4));
  }

  async deleteUserData(userId: string): Promise<number> {
    const count = this.visits.get(userId)?.length ?? 0;
    this.visits.delete(userId);
    this.top4.delete(userId);
    for (const heart of [...this.hearts.values()]) {
      if (heart.userId === userId) this.hearts.delete(heartKey(heart));
    }
    return count;
  }
}

interface SupabaseVisitRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_address: string | null;
  restaurant_image: string | null;
  cuisine: string | null;
  visit_date: string | null;
  rating: number;
  notes: string | null;
  dishes_tried: string[] | null;
  tags?: string[] | null;
  created_at: string;
  updated_at: string;
}

/** Postgres error code for a row that clashes with a unique index. */
const UNIQUE_VIOLATION = "23505";

/** Failures are thrown, never hidden: the app keeps the entry on the device and tries again. */
export class SupabaseRestaurantVisitStore implements RestaurantVisitStore {
  private readonly client: SupabaseClient;

  constructor(clientOrUrl: SupabaseClient | string, secretKey?: string) {
    if (typeof clientOrUrl === "string") {
      this.client = createClient(clientOrUrl, secretKey || "", {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } else {
      this.client = clientOrUrl;
    }
  }

  private rowToVisit(row: SupabaseVisitRow): RestaurantVisitLog {
    return {
      id: row.id,
      userId: row.user_id,
      restaurantId: row.restaurant_id,
      restaurantName: row.restaurant_name,
      restaurantAddress: row.restaurant_address || undefined,
      restaurantImage: row.restaurant_image || undefined,
      cuisine: row.cuisine || undefined,
      visitDate: row.visit_date || undefined,
      rating: Number(row.rating),
      notes: row.notes || "",
      dishesTried: Array.isArray(row.dishes_tried) ? row.dishes_tried : [],
      tags: Array.isArray(row.tags) ? row.tags : [],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async getUserVisits(userId: string): Promise<RestaurantVisitLog[]> {
    const { data, error } = await this.client
      .from("restaurant_visits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Failed to read visits: ${error.message}`);
    return (data as SupabaseVisitRow[]).map((r) => this.rowToVisit(r));
  }

  async saveVisit(input: RestaurantVisitLog): Promise<RestaurantVisitLog> {
    // The id comes from the app and the upsert matches on it alone: an id that is
    // already someone else's gets a new one instead of overwriting their entry.
    const { data: owner } = await this.client
      .from("restaurant_visits")
      .select("user_id")
      .eq("id", input.id)
      .maybeSingle()
      .then((result) => result, () => ({ data: null }));
    const visit = owner && owner.user_id !== input.userId ? { ...input, id: randomUUID() } : input;
    const payload: Partial<SupabaseVisitRow> = {
      id: visit.id,
      user_id: visit.userId,
      restaurant_id: visit.restaurantId,
      restaurant_name: visit.restaurantName,
      restaurant_address: visit.restaurantAddress || null,
      restaurant_image: visit.restaurantImage || null,
      cuisine: visit.cuisine || null,
      visit_date: visit.visitDate || null,
      rating: visit.rating,
      notes: visit.notes || "",
      dishes_tried: visit.dishesTried || [],
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await this.client
      .from("restaurant_visits")
      .upsert(payload)
      .select()
      .single();
    if (error?.code === UNIQUE_VIOLATION && visit.visitDate) return this.joinVisit(payload, visit.visitDate);
    if (error) throw new Error(`Failed to save visit: ${error.message}`);
    return this.rowToVisit(data as SupabaseVisitRow);
  }

  /** One entry per place and day: the same visit logged from another device updates the first one. */
  private async joinVisit(payload: Partial<SupabaseVisitRow>, visitDate: string): Promise<RestaurantVisitLog> {
    const { id, ...changes } = payload;
    const { data, error } = await this.client
      .from("restaurant_visits")
      .update(changes)
      .eq("user_id", payload.user_id)
      .eq("restaurant_id", payload.restaurant_id)
      .eq("visit_date", visitDate)
      .select()
      .single();
    if (error) throw new Error(`Failed to save visit: ${error.message}`);
    // An entry moved to that day now lives in the other one.
    await this.deleteVisit(id!, payload.user_id!);
    return this.rowToVisit(data as SupabaseVisitRow);
  }

  async deleteVisit(visitId: string, userId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("restaurant_visits")
      .delete()
      .eq("id", visitId)
      .eq("user_id", userId)
      .select();
    if (error) throw new Error(`Failed to delete visit: ${error.message}`);
    return data.length > 0;
  }

  async getUserTop4(userId: string): Promise<RestaurantCandidate[]> {
    const { data, error } = await this.client
      .from("user_top4")
      .select("restaurants")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(`Failed to read Top 4: ${error.message}`);
    return Array.isArray(data?.restaurants) ? (data.restaurants as RestaurantCandidate[]) : [];
  }

  async saveUserTop4(userId: string, restaurants: RestaurantCandidate[]): Promise<void> {
    const { error } = await this.client.from("user_top4").upsert({
      user_id: userId,
      restaurants: restaurants.slice(0, 4),
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(`Failed to save Top 4: ${error.message}`);
  }

  async setDishHeart(userId: string, restaurantId: string, dish: string, liked: boolean): Promise<void> {
    if (!liked) {
      const { error } = await this.client
        .from("dish_hearts")
        .delete()
        .eq("user_id", userId)
        .eq("restaurant_id", restaurantId)
        .eq("dish", dish);
      if (error) throw new Error(`Failed to remove heart: ${error.message}`);
      return;
    }
    const { error } = await this.client.from("dish_hearts").insert({ user_id: userId, restaurant_id: restaurantId, dish });
    // Already there: putting it twice is the same as once.
    if (error && error.code !== UNIQUE_VIOLATION) throw new Error(`Failed to add heart: ${error.message}`);
  }

  async getRestaurantDishHearts(restaurantId: string): Promise<Record<string, number>> {
    const { data, error } = await this.client
      .from("dish_hearts")
      .select("dish")
      .eq("restaurant_id", restaurantId);
    if (error) throw new Error(`Failed to read dish hearts: ${error.message}`);
    const counts: Record<string, number> = {};
    for (const row of (data ?? []) as Array<{ dish: string }>) counts[row.dish] = (counts[row.dish] ?? 0) + 1;
    return counts;
  }

  async getRestaurantLikedDishes(restaurantId: string): Promise<Record<string, string[]>> {
    const { data, error } = await this.client
      .from("dish_hearts")
      .select("user_id, dish")
      .eq("restaurant_id", restaurantId);
    if (error) throw new Error(`Failed to read dish hearts: ${error.message}`);
    const byUser: Record<string, string[]> = {};
    for (const row of (data ?? []) as Array<{ user_id: string; dish: string }>) {
      (byUser[row.user_id] ??= []).push(row.dish);
    }
    return byUser;
  }

  async getUserDishHearts(userId: string): Promise<DishHeartRef[]> {
    const { data, error } = await this.client
      .from("dish_hearts")
      .select("restaurant_id, dish")
      .eq("user_id", userId);
    if (error) throw new Error(`Failed to read dish hearts: ${error.message}`);
    return ((data ?? []) as Array<{ restaurant_id: string; dish: string }>).map((row) => ({ restaurantId: row.restaurant_id, dish: row.dish }));
  }

  async deleteUserData(userId: string): Promise<number> {
    const visits = await this.client
      .from("restaurant_visits")
      .delete()
      .eq("user_id", userId)
      .select("id");
    if (visits.error) throw new Error(`Failed to delete visits: ${visits.error.message}`);
    const top4 = await this.client.from("user_top4").delete().eq("user_id", userId);
    if (top4.error) throw new Error(`Failed to delete Top 4: ${top4.error.message}`);
    const hearts = await this.client.from("dish_hearts").delete().eq("user_id", userId);
    if (hearts.error) throw new Error(`Failed to delete dish hearts: ${hearts.error.message}`);
    return visits.data?.length ?? 0;
  }
}

export function createRestaurantVisitStore(): RestaurantVisitStore {
  const client = getSupabaseClient();
  if (client) {
    return new SupabaseRestaurantVisitStore(client);
  }
  return new MemoryRestaurantVisitStore();
}
