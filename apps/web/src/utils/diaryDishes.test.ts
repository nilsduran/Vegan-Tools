import { describe, expect, it } from "vitest";
import type { MenuDraft, MenuItem } from "@vegan-tools/domain";
import { diaryDishes } from "./diaryDishes.js";

const item = (name: string, verdict: MenuItem["verdict"], mods: MenuItem["modifications"] = []) =>
  ({ id: name, name, verdict, modifications: mods }) as MenuItem;
const suggestion = { target: "vegan" as const, note: "Without the cheese", noteCa: "Sense formatge", suggested: true };
const stated = { target: "vegan" as const, note: "Ask for tofu", noteCa: "Demana tofu" };

describe("diaryDishes", () => {
  it("offers the vegan dishes first, then the adaptable ones, then the marked suggestions", () => {
    const menu = { sections: [{ items: [
      item("Margherita", "vegetarian", [suggestion]),
      item("Bowl", "vegetarian", [stated]),
      item("Marinara", "vegan"),
      item("Carbonara", "non_vegetarian", [suggestion]),
    ] }] } as unknown as MenuDraft;
    const { names, marks } = diaryDishes(menu, "ca");
    expect(names).toEqual(["Marinara", "Bowl", "Margherita"]);
    expect(marks.Margherita).toEqual({ text: "sense formatge?", suggested: true });
    expect(marks.Bowl?.suggested).toBe(false);
    expect(marks.Marinara).toBeUndefined();
  });
});
