import { describe, expect, it } from "vitest";
import { applySecondLook, secondLookRequest } from "./second-look.js";

const dish = (originalName: string, verdict: string, more = {}) => ({ id: originalName, originalName, name: originalName, verdict, reason: "", modifications: [], ...more });
const sections = [{ id: "s", name: "Menu", items: [dish("Hummus", "vegan"), dish("Amanida amb feta", "vegetarian"), dish("Sopa", "unknown"), dish("Creps", "vegetarian", { modifiableTo: "vegan" })] }] as never;

describe("the second look at the dishes that are not vegan", () => {
  it("does not ask about the vegan ones", () => {
    const text = JSON.stringify(secondLookRequest(sections));
    expect(text).toContain("Amanida amb feta");
    expect(text).not.toContain("Hummus");
    expect(secondLookRequest([{ id: "s", name: "", items: [dish("Hummus", "vegan")] }] as never)).toBeUndefined();
  });

  it("says what can be left out, without making the dish vegan", () => {
    const items = applySecondLook(sections, [{ number: 0, without: "feta", withoutCa: "feta" }, { number: 2, without: "egg", withoutCa: "ou" }])[0]!.items;
    expect(items[1]).toMatchObject({ verdict: "vegetarian", modifiableTo: "vegan", modifications: [{ target: "vegan" }] });
    expect(items[3]!.modifications).toEqual([]);
  });

  it("keeps what the menu offers, in its words", () => {
    const items = applySecondLook(sections, [{ number: 0, without: "feta", withoutCa: "feta", offer: "Vegan cheese for 1 €.", offerCa: "Formatge vegà per 1 €." }])[0]!.items;
    expect(items[1]!.modificationNoteCa).toBe("Formatge vegà per 1 €.");
  });

  it("corrects a verdict, but never to vegan", () => {
    const items = applySecondLook(sections, [{ number: 0, verdict: "vegan", reason: "x" }, { number: 1, verdict: "non_vegetarian", reason: "Fish stock." }])[0]!.items;
    expect(items.map(({ verdict }) => verdict)).toEqual(["vegan", "vegetarian", "non_vegetarian", "vegetarian"]);
  });
});
