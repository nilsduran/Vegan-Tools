/**
 * @file diary.ts
 * @description Letterboxd-style restaurant visit diary and favorites system.
 * Features:
 * - Strictly requires an authenticated user account (no anonymous local logs).
 * - User-scoped storage for visit logs and Top 4 favorites.
 * - Optional visit date: defaults to current date (YYYY-MM-DD), but can be unset for dateless visits.
 * - Star rating distribution histogram computation (0.5 to 5.0 in 10 half-star bins).
 * - "Top 4 Favorite Restaurants" pinned showcase.
 *
 * The diary lives on the device first. Each change is noted as pending until the account has it,
 * so an entry made while the API is asleep or offline is sent the next time the diary opens.
 * The same goes for the review that comes with a visit, and for the Top 4.
 */

import { useState, useEffect } from "react";
import type { CreateReviewRequest, RestaurantCandidate } from "@vegan-tools/domain";
import {
  fetchUserVisits,
  getUserReviews,
  saveUserVisitApi,
  deleteUserVisitApi,
  fetchUserTop4,
  saveUserTop4Api,
  submitRestaurantReview,
} from "../api";
import { saveCachedRestaurants } from "./restaurantCache";
import { generateSafeUUID } from "./uuid";

export interface RestaurantVisitLog {
  id: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantAddress?: string;
  restaurantImage?: string;
  cuisine?: string;
  visitDate?: string; // Optional YYYY-MM-DD
  rating: number; // 0.5 to 5.0
  notes?: string;
  dishesTried?: string[];
  tags?: string[];
  photos?: string[];
  /** The public review written with the visit, until it is published. */
  unpublishedReview?: VisitReview;
  createdAt: string;
  updatedAt: string;
}

/** As it was written, whatever changes later in the visit. Photos are never published. */
export type VisitReview = Omit<CreateReviewRequest, "photos">;

export interface RatingHistogramBin {
  score: number; // 0.5, 1.0, 1.5, ..., 5.0
  count: number;
  percentage: number;
}

const STORAGE_DIARY_PREFIX = "vegan_tools_diary_";
const STORAGE_PENDING_PREFIX = "vegan_tools_diary_pending_";
const STORAGE_TOP4_PREFIX = "vegan_tools_top4_";

const DIARY_UPDATED_EVENT = "vegan_tools_diary_updated";
const TOP4_UPDATED_EVENT = "vegan_tools_top4_updated";

function getDiaryKey(userId: string): string {
  return `${STORAGE_DIARY_PREFIX}${userId}_v1`;
}

function getTop4Key(userId: string): string {
  return `${STORAGE_TOP4_PREFIX}${userId}_v1`;
}

function getPendingKey(userId: string): string {
  return `${STORAGE_PENDING_PREFIX}${userId}_v1`;
}

/** The Top 4 the account does not have yet, as it has to be sent. */
function getPendingTop4Key(userId: string): string {
  return `${STORAGE_TOP4_PREFIX}pending_${userId}_v1`;
}

/** The database only takes UUIDs. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PendingChange = "save" | "delete";

/** Changes the account does not have yet, by visit id. */
function getPendingChanges(userId: string): Record<string, PendingChange> {
  try {
    return JSON.parse(localStorage.getItem(getPendingKey(userId)) ?? "{}") as Record<string, PendingChange>;
  } catch {
    return {};
  }
}

function setPendingChange(userId: string, visitId: string, change: PendingChange | undefined): void {
  const { [visitId]: _previous, ...others } = getPendingChanges(userId);
  localStorage.setItem(getPendingKey(userId), JSON.stringify(change ? { ...others, [visitId]: change } : others));
}

/**
 * Entries from before December 2026 have ids the database rejected, so the account never got them.
 * Done when reading, so that no screen ever holds an old id.
 */
function renewOldIds(userId: string, logs: RestaurantVisitLog[]): RestaurantVisitLog[] {
  if (logs.every((log) => UUID.test(log.id))) return logs;
  const renewed = logs.map((log) => {
    if (UUID.test(log.id)) return log;
    const id = generateSafeUUID();
    setPendingChange(userId, id, "save");
    return { ...log, id };
  });
  localStorage.setItem(getDiaryKey(userId), JSON.stringify(renewed));
  return renewed;
}

function storeDiaryLogs(userId: string, logs: RestaurantVisitLog[], detail: Record<string, unknown> = {}): void {
  localStorage.setItem(getDiaryKey(userId), JSON.stringify(logs));
  window.dispatchEvent(new CustomEvent(DIARY_UPDATED_EVENT, { detail: { userId, ...detail } }));
}

export function getDiaryLogs(userId?: string): RestaurantVisitLog[] {
  if (!userId || typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(getDiaryKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return renewOldIds(userId, parsed).sort((a, b) => {
        // Entries with dates first, sorted descending
        if (a.visitDate && b.visitDate) {
          return new Date(b.visitDate).getTime() - new Date(a.visitDate).getTime();
        }
        if (a.visitDate) return -1;
        if (b.visitDate) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }
    return [];
  } catch {
    return [];
  }
}

export function getLogsForRestaurant(restaurantId: string, userId?: string): RestaurantVisitLog[] {
  if (!userId) return [];
  return getDiaryLogs(userId).filter((l) => l.restaurantId === restaurantId);
}

export interface SaveVisitLogInput {
  id?: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantAddress?: string;
  restaurantImage?: string;
  cuisine?: string;
  visitDate?: string; // Optional YYYY-MM-DD
  rating: number; // 0.5 to 5.0
  notes?: string;
  dishesTried?: string[];
  tags?: string[];
  photos?: string[];
  /** To publish it as a review too. */
  review?: VisitReview;
}

/**
 * Saves a visit on this device and notes it as pending; `sendVisit` takes it to the account.
 * Throws when the device has no space left (the full-size photos of old visits can fill it).
 */
export function saveVisitLog(input: SaveVisitLogInput): RestaurantVisitLog {
  if (!input.userId) {
    throw new Error("Authentication required to save visit logs");
  }

  const logs = getDiaryLogs(input.userId);
  const dateStr = input.visitDate?.trim() ? input.visitDate.trim() : undefined;
  const now = new Date().toISOString();

  // Clamp rating between 0.5 and 5.0
  const rating = Math.min(Math.max(Number(input.rating) || 5, 0.5), 5);

  // The entry being edited, also if it moves to a day that already has one: the account joins them.
  // A new one updates that day's, because there is 1 log per restaurant per calendar day.
  let existingIndex = input.id ? logs.findIndex((l) => l.id === input.id) : -1;
  if (existingIndex < 0 && dateStr) {
    existingIndex = logs.findIndex((l) => l.restaurantId === input.restaurantId && l.visitDate === dateStr);
  }

  let updatedLog: RestaurantVisitLog;

  if (existingIndex >= 0) {
    const existing = logs[existingIndex]!;
    updatedLog = {
      ...existing,
      restaurantName: input.restaurantName || existing.restaurantName,
      restaurantAddress: input.restaurantAddress ?? existing.restaurantAddress,
      restaurantImage: input.restaurantImage ?? existing.restaurantImage,
      cuisine: input.cuisine ?? existing.cuisine,
      visitDate: dateStr,
      rating,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      dishesTried: input.dishesTried !== undefined ? input.dishesTried : existing.dishesTried,
      tags: input.tags !== undefined ? input.tags : existing.tags,
      photos: input.photos !== undefined ? input.photos : existing.photos,
      unpublishedReview: input.review ?? existing.unpublishedReview,
      updatedAt: now,
    };
    logs[existingIndex] = updatedLog;
  } else {
    updatedLog = {
      id: input.id || generateSafeUUID(),
      userId: input.userId,
      restaurantId: input.restaurantId,
      restaurantName: input.restaurantName,
      restaurantAddress: input.restaurantAddress,
      restaurantImage: input.restaurantImage,
      cuisine: input.cuisine,
      visitDate: dateStr,
      rating,
      notes: input.notes,
      dishesTried: input.dishesTried,
      tags: input.tags,
      photos: input.photos,
      unpublishedReview: input.review,
      createdAt: now,
      updatedAt: now,
    };
    logs.unshift(updatedLog);
  }

  if (typeof window !== "undefined" && window.localStorage) {
    setPendingChange(input.userId, updatedLog.id, "save");
    storeDiaryLogs(input.userId, logs, { log: updatedLog });
  }

  return updatedLog;
}

/**
 * Saves one visit to the account, and publishes its review if it has one. Tells whether the
 * account has both. If not, they stay pending for the next sync.
 */
export async function sendVisit(log: RestaurantVisitLog, token: string): Promise<boolean> {
  const { userId } = log;
  try {
    const [saved] = await Promise.all([
      saveUserVisitApi(
        {
          id: log.id,
          userId,
          restaurantId: log.restaurantId,
          restaurantName: log.restaurantName,
          restaurantAddress: log.restaurantAddress,
          restaurantImage: log.restaurantImage,
          cuisine: log.cuisine,
          visitDate: log.visitDate,
          rating: log.rating,
          notes: log.notes ?? "",
          dishesTried: log.dishesTried ?? [],
          tags: log.tags ?? [],
        },
        token,
      ),
      log.unpublishedReview &&
        submitRestaurantReview(log.restaurantId, log.unpublishedReview, token),
    ]);
    const logs = getDiaryLogs(userId);
    const current = logs.find((l) => l.id === log.id);
    if (!current) {
      // Deleted here while it was being saved.
      setPendingChange(userId, saved.id, "delete");
      return true;
    }
    if (current.updatedAt !== log.updatedAt) return true; // Edited meanwhile: that change is still pending.
    setPendingChange(userId, log.id, undefined);
    storeDiaryLogs(
      userId,
      logs
        // The id changes if the account already had this place and day, logged from another device.
        .filter((l) => l === current || l.id !== saved.id)
        .map((l) => (l === current ? { ...l, id: saved.id, unpublishedReview: undefined } : l)),
    );
    return true;
  } catch (err) {
    console.warn("Could not sync visit log to cloud:", err);
    return false;
  }
}

async function sendVisitDeletion(id: string, userId: string, token: string): Promise<void> {
  try {
    await deleteUserVisitApi(id, userId, token);
    setPendingChange(userId, id, undefined);
  } catch (err) {
    console.warn("Could not sync visit deletion to cloud:", err);
  }
}

async function sendPendingChanges(userId: string, token: string): Promise<void> {
  const logs = getDiaryLogs(userId);
  const pending = Object.entries(getPendingChanges(userId));
  const published = pending.some(([id]) => logs.find((l) => l.id === id)?.unpublishedReview)
    ? await getUserReviews(token)
    : [];
  for (const [id, change] of pending) {
    const log = logs.find((l) => l.id === id);
    if (change === "delete") await sendVisitDeletion(id, userId, token);
    else if (!log) setPendingChange(userId, id, undefined);
    else {
      // There is one review per place: this one must not replace another written later on another device.
      const outdated = published.some(
        (review) => review.restaurantId === log.restaurantId && new Date(review.updatedAt) > new Date(log.updatedAt),
      );
      await sendVisit(outdated ? { ...log, unpublishedReview: undefined } : log, token);
    }
  }
}

export function deleteVisitLog(id: string, userId: string, token?: string): void {
  if (!userId) return;
  const logs = getDiaryLogs(userId).filter((l) => l.id !== id);
  if (typeof window !== "undefined" && window.localStorage) {
    setPendingChange(userId, id, UUID.test(id) ? "delete" : undefined);
    storeDiaryLogs(userId, logs, { deletedId: id });
    if (token && UUID.test(id)) void sendVisitDeletion(id, userId, token);
  }
}

/** Removes this user's diary and Top 4 from this device. */
export function clearLocalDiaryData(userId: string): void {
  try {
    localStorage.removeItem(getDiaryKey(userId));
    localStorage.removeItem(getPendingKey(userId));
    localStorage.removeItem(getTop4Key(userId));
    localStorage.removeItem(getPendingTop4Key(userId));
  } catch {
    // Storage unavailable (private mode): nothing to clear.
  }
}

export function getRatingHistogram(logs: RestaurantVisitLog[]): RatingHistogramBin[] {
  // 10 half-star bins: 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0
  const scores = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];
  const counts: Record<number, number> = {};
  for (const s of scores) {
    counts[s] = 0;
  }

  for (const log of logs) {
    // Snap to closest half-star
    const rounded = Math.round(log.rating * 2) / 2;
    const clamped = Math.min(Math.max(rounded, 0.5), 5.0);
    counts[clamped] = (counts[clamped] || 0) + 1;
  }

  const maxCount = Math.max(...Object.values(counts), 1);

  return scores.map((score) => {
    const count = counts[score] || 0;
    return {
      score,
      count,
      percentage: Math.round((count / maxCount) * 100),
    };
  });
}

export function getUserTop4(userId?: string): string[] {
  if (!userId || typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(getTop4Key(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
  } catch {
    return [];
  }
}

export function setUserTop4(ids: string[], userId: string): void {
  if (!userId) return;
  const clean = ids.filter(Boolean).slice(0, 4);
  if (typeof window !== "undefined" && window.localStorage) {
    localStorage.setItem(getTop4Key(userId), JSON.stringify(clean));
    window.dispatchEvent(
      new CustomEvent(TOP4_UPDATED_EVENT, { detail: { userId, top4: clean } }),
    );
  }
}

/** Sends the Top 4 chosen on this device, if the account does not have it yet. */
async function sendPendingTop4(userId: string, token?: string): Promise<void> {
  const key = getPendingTop4Key(userId);
  const pending = localStorage.getItem(key);
  if (!pending || !token) return;
  try {
    await saveUserTop4Api(userId, JSON.parse(pending) as RestaurantCandidate[], token);
    // If it changed meanwhile, that choice is still pending.
    if (localStorage.getItem(key) === pending) localStorage.removeItem(key);
  } catch (err) {
    console.warn("Could not sync top 4 favorites to cloud:", err);
  }
}

export async function syncUserDiaryFromCloud(userId: string, token?: string | null): Promise<RestaurantVisitLog[]> {
  if (!userId || typeof window === "undefined" || !window.localStorage) return [];
  if (!token) return getDiaryLogs(userId);
  try {
    await sendPendingChanges(userId, token);
    const rawCloudVisits = await Promise.resolve(fetchUserVisits(userId, token));
    const cloudVisits = Array.isArray(rawCloudVisits) ? rawCloudVisits : [];
    if (cloudVisits.length === 0) return getDiaryLogs(userId);

    const localLogs = getDiaryLogs(userId);
    const localMap = new Map<string, RestaurantVisitLog>();
    for (const log of localLogs) {
      localMap.set(log.id, log);
    }

    // What is still pending here is newer than what the account has.
    const pending = getPendingChanges(userId);
    let modified = false;
    for (const remote of cloudVisits) {
      if (pending[remote.id]) continue;
      const existing = localMap.get(remote.id);
      if (!existing) {
        localMap.set(remote.id, remote);
        modified = true;
      } else {
        if (new Date(remote.updatedAt).getTime() > new Date(existing.updatedAt).getTime()) {
          // Tags and photos are only kept on the device.
          const tags = remote.tags?.length ? remote.tags : existing.tags;
          localMap.set(remote.id, { ...existing, ...remote, tags });
          modified = true;
        }
      }
    }

    if (modified) {
      const merged = Array.from(localMap.values()).sort((a, b) => {
        if (a.visitDate && b.visitDate) {
          return new Date(b.visitDate).getTime() - new Date(a.visitDate).getTime();
        }
        if (a.visitDate) return -1;
        if (b.visitDate) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      localStorage.setItem(getDiaryKey(userId), JSON.stringify(merged));
      window.dispatchEvent(
        new CustomEvent(DIARY_UPDATED_EVENT, { detail: { userId } }),
      );
      return merged;
    }
    return localLogs;
  } catch (err) {
    console.warn("Failed to sync diary with cloud:", err);
    return getDiaryLogs(userId);
  }
}

export function useDiaryLogs(userId?: string, token?: string | null) {
  const [logs, setLogs] = useState<RestaurantVisitLog[]>(() => getDiaryLogs(userId));

  useEffect(() => {
    setLogs(getDiaryLogs(userId));

    if (userId) {
      void Promise.resolve(syncUserDiaryFromCloud(userId, token))
        .then((synced) => {
          if (Array.isArray(synced)) {
            setLogs(synced);
          }
        })
        .catch(() => {});
    }

    const handleUpdate = (e?: Event) => {
      const customEvent = e as CustomEvent<{ userId?: string }> | undefined;
      if (!customEvent?.detail?.userId || customEvent.detail.userId === userId) {
        setLogs(getDiaryLogs(userId));
      }
    };

    window.addEventListener(DIARY_UPDATED_EVENT, handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener(DIARY_UPDATED_EVENT, handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, [userId, token]);

  return logs;
}

export function useUserTop4(userId?: string, token?: string) {
  const [top4, setTop4State] = useState<string[]>(() => getUserTop4(userId));

  useEffect(() => {
    setTop4State(getUserTop4(userId));

    if (userId) {
      void sendPendingTop4(userId, token)
        .then(() => fetchUserTop4(userId))
        .then((restaurants) => {
          // What is still pending here is newer than what the account has.
          if (localStorage.getItem(getPendingTop4Key(userId))) return;
          if (restaurants && Array.isArray(restaurants) && restaurants.length > 0) {
            saveCachedRestaurants(restaurants);
            const ids = restaurants.map((r) => r.id);
            setUserTop4(ids, userId);
            setTop4State(ids);
          }
        })
        .catch(() => {});
    }

    const handleUpdate = (e?: Event) => {
      const customEvent = e as CustomEvent<{ userId?: string }> | undefined;
      if (!customEvent?.detail?.userId || customEvent.detail.userId === userId) {
        setTop4State(getUserTop4(userId));
      }
    };

    window.addEventListener(TOP4_UPDATED_EVENT, handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener(TOP4_UPDATED_EVENT, handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, [userId, token]);

  const updateTop4 = (ids: string[], restaurantsToSave?: RestaurantCandidate[]) => {
    if (!userId) return;
    const clean = ids.slice(0, 4);
    const candidates =
      restaurantsToSave ||
      clean.map((id) => ({
        id,
        name: id,
        latitude: 0,
        longitude: 0,
        address: "",
        mapUrl: "https://openstreetmap.org",
        provider: "curated" as const,
      }));
    // First what has to be sent: if there is no space for it, the change must not seem made.
    localStorage.setItem(getPendingTop4Key(userId), JSON.stringify(candidates));
    setUserTop4(clean, userId);
    setTop4State(clean);
    void sendPendingTop4(userId, token);
  };

  return { top4, updateTop4 };
}
