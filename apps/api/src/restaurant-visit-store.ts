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
  /**
   * Puts or takes away a heart on a dish of one of the user's visits. A person has one heart
   * per dish of a restaurant, so a heart on another visit of the same restaurant blocks it.
   */
  setDishHeart(userId: string, visitId: string, dish: string, liked: boolean): Promise<DishHeartResult>;
  /** Hearts per dish of a restaurant, counted without saying who put them. */
  getRestaurantDishHearts(restaurantId: string): Promise<Record<string, number>>;
  /** The hearts this user has put, for the visits they are on. */
  getUserDishHearts(userId: string): Promise<Array<{ visitId: string; dish: string }>>;
  /** The dishes each person liked at this restaurant, for the reviews they wrote (public with the review). */
  getRestaurantLikedDishes(restaurantId: string): Promise<Record<string, string[]>>;
}

export type DishHeartResult = "ok" | "visit_not_found" | "dish_not_in_visit" | "liked_on_another_visit";

/** Shared rule: the dish must be one the visit lists (exact name). */
function visitListsDish(visit: RestaurantVisitLog, dish: string): boolean {
  return visit.dishesTried.includes(dish);
}

interface DishHeart {
  userId: string;
  visitId: string;
  restaurantId: string;
  dish: string;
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
    // A dish taken off the visit takes its heart with it.
    for (const heart of [...this.hearts.values()]) {
      if (heart.visitId === toSave.id && !toSave.dishesTried.includes(heart.dish)) this.hearts.delete(heartKey(heart));
    }
    return toSave;
  }

  async deleteVisit(visitId: string, userId: string): Promise<boolean> {
    const list = this.visits.get(userId);
    if (!list) return false;

    const initialLength = list.length;
    const filtered = list.filter((v) => v.id !== visitId);
    this.visits.set(userId, filtered);
    for (const heart of [...this.hearts.values()]) {
      if (heart.userId === userId && heart.visitId === visitId) this.hearts.delete(heartKey(heart));
    }
    return filtered.length < initialLength;
  }

  // Map of "userId|restaurantId|dish" -> heart
  private readonly hearts = new Map<string, DishHeart>();

  async setDishHeart(userId: string, visitId: string, dish: string, liked: boolean): Promise<DishHeartResult> {
    const visit = (this.visits.get(userId) || []).find((v) => v.id === visitId);
    if (!visit) return "visit_not_found";
    if (!visitListsDish(visit, dish)) return "dish_not_in_visit";
    const heart: DishHeart = { userId, visitId, restaurantId: visit.restaurantId, dish };
    const key = heartKey(heart);
    if (!liked) {
      this.hearts.delete(key);
      return "ok";
    }
    const existing = this.hearts.get(key);
    if (existing && existing.visitId !== visitId) return "liked_on_another_visit";
    this.hearts.set(key, heart);
    return "ok";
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

  async getUserDishHearts(userId: string): Promise<Array<{ visitId: string; dish: string }>> {
    return [...this.hearts.values()]
      .filter((heart) => heart.userId === userId)
      .map(({ visitId, dish }) => ({ visitId, dish }));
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
    const saved = this.rowToVisit(data as SupabaseVisitRow);
    await this.dropHeartsOfRemovedDishes(saved.id, saved.dishesTried);
    return saved;
  }

  /** A dish taken off the visit takes its heart with it. */
  private async dropHeartsOfRemovedDishes(visitId: string, dishesTried: string[]): Promise<void> {
    const { data, error } = await this.client.from("dish_hearts").select("dish").eq("visit_id", visitId);
    if (error) throw new Error(`Failed to read hearts: ${error.message}`);
    const removed = ((data ?? []) as Array<{ dish: string }>).map((row) => row.dish).filter((dish) => !dishesTried.includes(dish));
    for (const dish of removed) {
      const { error: deleteError } = await this.client.from("dish_hearts").delete().eq("visit_id", visitId).eq("dish", dish);
      if (deleteError) throw new Error(`Failed to remove heart: ${deleteError.message}`);
    }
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
    const joined = this.rowToVisit(data as SupabaseVisitRow);
    await this.dropHeartsOfRemovedDishes(joined.id, joined.dishesTried);
    return joined;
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

  async setDishHeart(userId: string, visitId: string, dish: string, liked: boolean): Promise<DishHeartResult> {
    const { data: visit, error: visitError } = await this.client
      .from("restaurant_visits")
      .select("id, restaurant_id, dishes_tried")
      .eq("id", visitId)
      .eq("user_id", userId)
      .maybeSingle();
    if (visitError) throw new Error(`Failed to read visit: ${visitError.message}`);
    if (!visit) return "visit_not_found";
    if (!(Array.isArray(visit.dishes_tried) && visit.dishes_tried.includes(dish))) return "dish_not_in_visit";

    if (!liked) {
      const { error } = await this.client
        .from("dish_hearts")
        .delete()
        .eq("visit_id", visitId)
        .eq("dish", dish);
      if (error) throw new Error(`Failed to remove heart: ${error.message}`);
      return "ok";
    }

    const { data: already, error: readError } = await this.client
      .from("dish_hearts")
      .select("visit_id")
      .eq("visit_id", visitId)
      .eq("dish", dish)
      .maybeSingle();
    if (readError) throw new Error(`Failed to read hearts: ${readError.message}`);
    if (already) return "ok";

    const { error } = await this.client.from("dish_hearts").insert({
      visit_id: visitId,
      user_id: userId,
      restaurant_id: visit.restaurant_id,
      dish,
    });
    if (error?.code === UNIQUE_VIOLATION) return "liked_on_another_visit";
    if (error) throw new Error(`Failed to add heart: ${error.message}`);
    return "ok";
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

  async getUserDishHearts(userId: string): Promise<Array<{ visitId: string; dish: string }>> {
    const { data, error } = await this.client
      .from("dish_hearts")
      .select("visit_id, dish")
      .eq("user_id", userId);
    if (error) throw new Error(`Failed to read dish hearts: ${error.message}`);
    return ((data ?? []) as Array<{ visit_id: string; dish: string }>).map((row) => ({ visitId: row.visit_id, dish: row.dish }));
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
