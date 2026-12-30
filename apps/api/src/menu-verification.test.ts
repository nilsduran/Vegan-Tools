import { describe, expect, it, vi } from "vitest";
import type { MenuDraft, MenuItem } from "@vegan-tools/domain";
import { doubtVagueDishes, reviewInBatches, verifyVeganDishes } from "./menu-verification.js";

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

  it("reads in the description that the animal word of a name is a plant version", async () => {
    const result = await verifyVeganDishes(menuWith([
      dish("a", "Nutter Butter", "vegan", "Roasted almond butter, sliced banana"),
      dish("b", "POLLO BBQ VEGGIE", "vegan", "Vegan mozzarella, peppers, vegan chicken"),
      dish("c", "Pizza Vegana PROSCIUTTO", "vegan", "Tomato, vegan ham"),
      // Fake crab is often fish: only "probably".
      dish("d", "Fals seitons en vinagre", "vegan", "Marinated courgette"),
    ]));
    expect(verdicts(result)).toEqual({ a: "vegan", b: "vegan", c: "vegan", d: "probably_vegan" });
  });

  it("does not lower a vegan dish for a plant butter or a vegan feta, but still lowers the real animal word", async () => {
    const result = await verifyVeganDishes(menuWith([
      dish("a", "Tostada amb almond butter", "vegan"),
      dish("b", "Amanida amb vegan coconut feta cheese", "vegan"),
      dish("c", "Tostada amb mantega", "vegan"),
      dish("d", "Amanida amb formatge", "vegan"),
    ]));
    expect(verdicts(result)).toEqual({ a: "vegan", b: "vegan", c: "vegetarian", d: "vegetarian" });
  });

  it("still lowers a name with an animal word when the description does not explain it, or has another one", async () => {
    const result = await verifyVeganDishes(menuWith([
      dish("a", "Butter toast", "vegan", "Dark chocolate, cocoa butter"),
      dish("b", "Pollo BBQ", "vegan", "Vegan mozzarella, peppers"),
      dish("c", "Pollo BBQ", "vegan", "Vegan ham, peppers"),
      dish("d", "Pollo BBQ veggie", "vegan", "Vegan chicken, parmesan"),
      dish("e", "Butter chicken", "vegan", "Almond butter, rice"),
      dish("f", "Fals risotto de gambes", "vegan", "Coliflor"),
      dish("g", "Fals cranc", "vegan", "Surimi, peix blanc"),
      dish("h", "Seitons en vinagre", "vegan"),
      dish("i", "Nutter Butter", "vegan"),
    ]));
    const { a, b, c, d, e, f, g, h, i } = verdicts(result);
    expect({ a, i }).toEqual({ a: "vegetarian", i: "vegetarian" });
    expect({ b, c, d, e, f, g, h }).toEqual({ b: "non_vegetarian", c: "non_vegetarian", d: "non_vegetarian", e: "non_vegetarian", f: "non_vegetarian", g: "non_vegetarian", h: "non_vegetarian" });
  });

  it("does not take a vegan version that has to be asked for as what the dish has", async () => {
    const descriptions = [
      "Lettuce, tomato. Vegan chicken option", "Lettuce, or vegan chicken", "Vegan chicken available",
      "Ask for vegan chicken instead", "Lettuce, vegan chicken +1€", "Extra vegan chicken", "Opció amb pollastre vegà", "Can be made with vegan chicken",
    ];
    const result = await verifyVeganDishes(menuWith(descriptions.map((text, index) => dish(String(index), "Veggie chicken burger", "vegan", text))));
    expect(Object.values(verdicts(result))).toEqual(descriptions.map(() => "non_vegetarian"));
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

describe("doubtVagueDishes", () => {
  const doubted = (menu: MenuDraft): MenuDraft => ({ ...menu, sections: doubtVagueDishes(menu.sections) });

  it("does not call vegan a dish that only says paella or broth", () => {
    const result = doubted(menuWith([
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

  it("calls at most probably vegan a dish that usually has dairy, egg or stock", () => {
    const result = doubted(menuWith([
      dish("a", "Croquetes de bolets", "vegan"),
      dish("b", "Risotto de verdures", "vegan"),
      dish("c", "Brownie", "vegan"),
      dish("d", "Hummus amb verdures", "vegan"),
      { ...dish("e", "Lasanya de verdures", "probably_vegan"), reason: "It may have egg." },
      dish("f", "Pancakes", "vegan", "Vegan option available"),
      { ...dish("g", "Brownie de nous", "vegan"), reason: "No animal ingredient is listed." },
    ]));
    expect(verdicts(result)).toEqual({ a: "probably_vegan", b: "probably_vegan", c: "probably_vegan", d: "vegan", e: "probably_vegan", f: "probably_vegan", g: "probably_vegan" });
    expect(result.sections[0]!.items[0]!.reasonCa).toMatch(/pregunta-ho al personal/);
    // What the AI said of a dish that was already in doubt is more precise.
    expect(result.sections[0]!.items[4]!.reason).toBe("It may have egg.");
  });

  it("keeps vegan the doubtful dishes that the menu says are vegan (real menus)", () => {
    const said = (name: string, reason: string, description = "") => ({ ...dish(name, name, "vegan" as const, description), reason });
    const result = doubted(menuWith([
      said("L'Amanida Russa s'ha fet Vegana", "It uses vegan mayonnaise."),
      said("Mango maki", "Mango roll; marked vegan on the menu."),
      said("Pancake Bowl!", "Tofu and vegetables.", "Vegan pancake and hollandaise"),
      said("Vegan Country Fried Portobella", "Listed as vegan, with gravy."),
      said("The Beyond Burger", "The menu states it is a 100% plant-based vegan burger."),
    ]));
    expect(new Set(Object.values(verdicts(result)))).toEqual(new Set(["vegan"]));
  });

  it("trusts the menu when it marks a paella as vegan, or lists it among the vegan dishes", () => {
    const marked = menuWith([{ ...dish("a", "Paella", "vegan"), reason: "Marked as vegan on the menu." }]);
    expect(verdicts(doubted(marked))).toEqual({ a: "vegan" });
    const listed = menuWith([dish("a", "Paella", "vegan")]);
    listed.sections[0]!.name = "Plats vegans";
    expect(verdicts(doubted(listed))).toEqual({ a: "vegan" });
    listed.sections[0]!.name = "100% vegà";
    expect(verdicts(doubted(listed))).toEqual({ a: "vegan" });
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
