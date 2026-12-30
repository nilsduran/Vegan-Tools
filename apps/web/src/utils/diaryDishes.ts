/**
 * The dishes of a menu that the diary offers: the vegan ones and, after them, those that can be made
 * vegan (first the ones the menu says so, then our suggestions, marked as such).
 */
import type { MenuDraft, MenuItem } from "@vegan-tools/domain";
import { tx, type Language } from "../i18n";

export interface DishMark {
  text: string;
  /** The menu does not say it: ask. */
  suggested: boolean;
}

function markOf(item: MenuItem, language: Language): DishMark | undefined {
  const mods = item.modifications ?? [];
  if (mods.some((mod) => mod.target === "vegan" && !mod.suggested) || item.modifiableTo === "vegan") {
    return { text: tx("Adaptable"), suggested: false };
  }
  // A suggestion only holds while the dish has no meat or fish.
  if (item.verdict !== "vegetarian" && item.verdict !== "probably_vegetarian") return undefined;
  const suggestion = mods.find((mod) => mod.target === "vegan" && mod.suggested);
  if (!suggestion) return undefined;
  const change = (language === "ca" && suggestion.noteCa?.trim()) || suggestion.note.trim();
  return { text: `${change.charAt(0).toLocaleLowerCase()}${change.slice(1)}?`, suggested: true };
}

export function diaryDishes(menu: MenuDraft | null | undefined, language: Language) {
  const items = menu?.sections.flatMap((section) => section.items) ?? [];
  const names = items.filter((item) => item.verdict === "vegan").map((item) => item.name);
  const marks: Record<string, DishMark> = {};
  const adaptable = items
    .filter((item) => item.verdict !== "vegan" && !names.includes(item.name))
    .flatMap((item) => {
      const mark = markOf(item, language);
      return mark ? [{ name: item.name, mark }] : [];
    })
    .sort((a, b) => Number(a.mark.suggested) - Number(b.mark.suggested));
  for (const { name, mark } of adaptable) marks[name] ??= mark;
  return { names: [...names, ...adaptable.map(({ name }) => name)], marks };
}
