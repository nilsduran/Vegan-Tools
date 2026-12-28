import { describe, expect, it, vi } from "vitest";
import type { MenuDraft, MenuItem } from "@vegan-tools/domain";
import { reviewInBatches, verifyVeganDishes } from "./menu-verification.js";

function dish(id: string, name: string, verdict: MenuItem["verdict"], description = ""): MenuItem {
  return { id, originalName: name, name, description, price: "", verdict, reason: "", modifications: [] };
}

function menuWith(items: MenuItem[]): MenuDraft {
  return {
    id: "m",
    editToken: "t",
    status: "ready",
    restaurantName: "",
    sourceLabel: "",
    sourceFiles: [],
    sourceCapturedAt: "2026-11-22T00:00:00.000Z",
    originalLanguage: "ca",
    sections: [{ id: "s", name: "Plats", items }],
    createdAt: "2026-11-22T00:00:00.000Z",
    originalDeleteAt: "2026-11-22T00:00:00.000Z",
  };
}

const verdicts = (menu: MenuDraft) => Object.fromEntries(menu.sections[0]!.items.map((item) => [item.id, item.verdict]));

describe("verifyVeganDishes", () => {
  it("lowers a 'vegan' dish whose description names an animal ingredient", async () => {
    const result = await verifyVeganDishes(menuWith([
      dish("a", "Amanida de tomàquet", "vegan", "amb formatge de cabra"),
      dish("b", "Crema de carbassa", "vegan", "amb daus de pernil"),
      dish("c", "Hummus", "vegan", "cigrons, tahina, llimona"),
    ]));
    expect(verdicts(result)).toEqual({ a: "vegetarian", b: "non_vegetarian", c: "vegan" });
  });

  it("applies the AI review only downwards and only to vegan dishes", async () => {
    const review = vi.fn().mockResolvedValue([
      { id: "risotto", risk: "likely", kind: "slaughter", ingredient: "chicken stock" },
      { id: "pasta", risk: "possible", kind: "secretion", ingredient: "egg" },
      { id: "salad", risk: "none" },
    ]);
    const result = await verifyVeganDishes(menuWith([
      dish("risotto", "Risotto de bolets", "vegan"),
      dish("pasta", "Tagliatelle fresques amb tomàquet", "vegan"),
      dish("salad", "Amanida verda", "vegan"),
      dish("cheese", "Taula de formatges", "vegetarian"),
    ]), { review });
    expect(verdicts(result)).toEqual({ risotto: "unknown", pasta: "probably_vegan", salad: "vegan", cheese: "vegetarian" });
    expect(review).toHaveBeenCalledWith([
      expect.objectContaining({ id: "risotto" }),
      expect.objectContaining({ id: "pasta" }),
      expect.objectContaining({ id: "salad" }),
    ]);
  });

  it("does not call vegan a dish that only says paella or broth", async () => {
    const result = await verifyVeganDishes(menuWith([
      dish("a", "Paella", "vegan"),
      dish("b", "Brou de la casa", "probably_vegan"),
      dish("c", "Paella (mín. 2 persones)", "probably_vegan", "Price per person"),
      dish("d", "Caldo casero", "vegan"),
      // Something says what it is made with: the review of the AI decides, as before.
      dish("e", "Paella de verdures", "vegan"),
      dish("f", "Paella", "probably_vegan", "Rice, artichokes, beans and vegetable stock"),
      dish("g", "Paella vegana", "vegan"),
      // It never raises a verdict.
      dish("h", "Paella", "non_vegetarian"),
    ]));
    expect(verdicts(result)).toEqual({
      a: "unknown", b: "unknown", c: "unknown", d: "unknown", e: "vegan", f: "probably_vegan", g: "vegan", h: "non_vegetarian",
    });
    expect(result.sections[0]!.items[0]!.reasonCa).toMatch(/pregunta-ho al personal/);
  });

  it("trusts the menu when it marks a paella as vegan, or lists it among the vegan dishes", async () => {
    const marked = menuWith([{ ...dish("a", "Paella", "vegan"), reason: "Marked as vegan on the menu." }]);
    expect(verdicts(await verifyVeganDishes(marked))).toEqual({ a: "vegan" });
    const listed = menuWith([dish("a", "Paella", "vegan")]);
    listed.sections[0]!.name = "Plats vegans";
    expect(verdicts(await verifyVeganDishes(listed))).toEqual({ a: "vegan" });
    listed.sections[0]!.name = "100% vegà";
    expect(verdicts(await verifyVeganDishes(listed))).toEqual({ a: "vegan" });
    expect(verdicts(await verifyVeganDishes(menuWith([dish("a", "Paella", "vegan")]), { isVegan: true }))).toEqual({ a: "vegan" });
  });

  it("keeps the rule check when the AI review fails", async () => {
    const result = await verifyVeganDishes(
      menuWith([dish("a", "Croissant", "vegan", "fet amb mantega")]),
      { review: vi.fn().mockRejectedValue(new Error("quota")) },
    );
    expect(verdicts(result)).toEqual({ a: "vegetarian" });
  });

  it("trusts 100% vegan venues", async () => {
    const review = vi.fn();
    const result = await verifyVeganDishes(menuWith([dish("a", "Formatge de la casa", "vegan")]), { isVegan: true, review });
    expect(verdicts(result)).toEqual({ a: "vegan" });
    expect(review).not.toHaveBeenCalled();
  });
});

describe("reviewInBatches", () => {
  const dishes = Array.from({ length: 200 }, (_, index) => ({ id: `d${index}`, name: `Plat ${index}`, description: "" }));

  it("reviews every dish of a very long menu", async () => {
    const review = vi.fn(async (batch: typeof dishes) => batch.map(({ id }) => ({ id, risk: "likely" as const })));
    expect((await reviewInBatches(dishes, review)).map(({ id }) => id)).toEqual(dishes.map(({ id }) => id));
    expect(Math.max(...review.mock.calls.map(([batch]) => batch.length))).toBeLessThanOrEqual(80);
  });

  it("keeps what the other questions said when one fails", async () => {
    const review = async (batch: typeof dishes) => {
      if (batch[0]!.id === "d0") throw new Error("503");
      return batch.map(({ id }) => ({ id, risk: "likely" as const }));
    };
    expect(await reviewInBatches(dishes, review)).toHaveLength(120);
  });
});
