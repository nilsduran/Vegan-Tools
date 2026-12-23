/**
 * @file menu-polling.ts
 * @description Follows a menu while the API reads it, passing on the dishes as they arrive.
 */

import type { MenuDraft } from "@vegan-tools/domain";
import { getMenuDraft } from "./api";

const POLL_MS = 1_500;
/** Without anything new for this long, the menu is given up. */
const PATIENCE_MS = 90_000;
const MAX_FAILURES = 4;

const countDishes = (menu: MenuDraft) =>
  menu.sections.reduce((total, section) => total + section.items.length, 0);

/**
 * Asks for the menu until it is finished. When it cannot be finished, the answer is "failed"
 * and keeps the dishes that had arrived.
 */
export async function followMenuDraft(
  initialDraft: MenuDraft,
  isCancelled: () => boolean,
  onProgress?: (menu: MenuDraft) => void,
): Promise<MenuDraft> {
  if (initialDraft.status !== "processing" || !initialDraft.editToken) return initialDraft;
  let current = initialDraft;
  let failures = 0;
  let askedAt = Date.now();
  let newsAt = Date.now();
  while (Date.now() - newsAt < PATIENCE_MS) {
    // Counting the time the API held the last answer waiting for more dishes.
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, askedAt + POLL_MS - Date.now())));
    if (isCancelled()) return current;
    askedAt = Date.now();
    try {
      const next = await getMenuDraft(current.id, current.editToken, countDishes(current));
      if (isCancelled() || next.status !== "processing") return next;
      failures = 0;
      if (countDishes(next) > countDishes(current) || next.stage !== current.stage) newsAt = Date.now();
      current = next;
      onProgress?.(next);
    } catch {
      failures += 1;
      if (failures >= MAX_FAILURES) {
        return {
          ...current,
          status: "failed",
          error: "Could not obtain official menu automatically. You can upload photos or PDF directly.",
        };
      }
    }
  }
  return {
    ...current,
    status: "failed",
    error: "Website analysis took too long. You can upload the menu directly as a photo or PDF.",
  };
}
