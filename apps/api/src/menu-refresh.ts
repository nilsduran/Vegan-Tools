/**
 * @file menu-refresh.ts
 * @description When a saved menu may be read again from its website, and when the new reading may take
 * its place for everyone. A menu that a person reviewed or uploaded is never replaced on its own.
 */

import { createHash } from "node:crypto";
import type { MenuDraft, MenuSection } from "@vegan-tools/domain";
import type { EditedPlace, EditSnapshot } from "./community-edits.js";
import { dishKey } from "./community-edits.js";

/** A website is not asked again about a menu read or checked this recently. */
export const RECHECK_AFTER_MS = 24 * 60 * 60 * 1000;
/** Fewer dishes than this share of the saved menu is more likely a broken page than a shorter menu. */
const LEAST_DISHES_KEPT = 0.6;

const dishesOf = (sections: MenuSection[]) => sections.flatMap((section) => section.items);

export function wasCheckedRecently(menu: MenuDraft, now = Date.now()): boolean {
  return now - Date.parse(menu.sourceCheckedAt || menu.sourceCapturedAt) < RECHECK_AFTER_MS;
}

/**
 * Only what the app read by itself from a website. It keeps the originals of those; the menus read in
 * batches and reviewed by hand have none, and an uploaded one says so in its label.
 */
export function isReplaceable(menu: MenuDraft): boolean {
  return menu.sourceLabel === "Restaurant website" && menu.sourceFiles.length > 0;
}

export const fingerprint = (files: Array<{ buffer: Buffer }>) =>
  files.map(({ buffer }) => createHash("sha256").update(buffer).digest("hex")).sort().join();

/** Whether the website still gives the same files, byte by byte. */
export function isSameSource(menu: MenuDraft, originals: Array<{ buffer: Buffer }>, found: Array<{ buffer: Buffer }>): boolean {
  const saved = menu.sourceHash ?? (originals.length > 0 ? fingerprint(originals) : undefined);
  return saved === fingerprint(found);
}

/**
 * Whether a new reading may take the place of the saved menu: it is about as long, and every dish that
 * people corrected is still there under the same name, so that their correction still applies. One that
 * people said can be eaten must also be described as before: the same name may now have cheese in it.
 */
export function mayReplace(place: EditedPlace, saved: MenuDraft, read: MenuDraft, edits: EditSnapshot): boolean {
  // What people corrected cannot be known now.
  if (!edits.complete) return false;
  const before = dishesOf(saved.sections);
  const after = dishesOf(read.sections);
  if (after.length === 0 || after.length < before.length * LEAST_DISHES_KEPT) return false;
  const keyOf = (dish: MenuSection["items"][number]) => dishKey(dish.originalName || dish.name);
  return dishesOf(edits.menu(place, saved).sections).every((dish, index) => {
    if (dish === before[index]) return true;
    const namesakes = after.filter((found) => keyOf(found) === keyOf(dish));
    const canBeEaten = /^(?:probably_)?(?:vegan|vegetarian)$/.test(dish.verdict);
    return namesakes.length > 0 && (!canBeEaten || namesakes.every((found) => found.description === dish.description));
  });
}
