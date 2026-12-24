import { describe, expect, it } from "vitest";
import { classifyIngredients, type IngredientFinding } from "@vegan-tools/domain";
import { markIngredients } from "./mark-ingredients";

const finding = (matchedAlias: string, status: IngredientFinding["status"] = "vegetarian") =>
  ({ id: matchedAlias, status, matchedAlias }) as IngredientFinding;
const marked = (text: string, findings: IngredientFinding[]) =>
  markIngredients(text, findings).filter((part) => part.marked).map((part) => part.text);

describe("markIngredients", () => {
  it("marks every time an animal ingredient appears, whatever its case", () => {
    expect(marked("Llet desnatada, sucre, sèrum de llet.", [finding("llet")])).toEqual(["Llet", "llet"]);
  });

  it("marks whole words only, also next to accents", () => {
    expect(marked("Galletes, mel, caramel, meló, llet", [finding("mel"), finding("llet")])).toEqual(["mel", "llet"]);
  });

  it.each([
    ["sucre, sèrum làctic en pols", ["sèrum làctic"]],
    ["matèria grassa làctia, sal", ["matèria grassa làctia"]],
    ["SUERO LÁCTEO, azúcar", ["SUERO LÁCTEO"]],
    ["Zucker, Hühnerei", ["Hühnerei"]],
    ["sucre, E 120, sal", ["E 120"]],
    ["llet desnatada, llet de coco", ["llet"]],
  ])("marks what the classifier finds in %s", (text, expected) => {
    expect(marked(text, classifyIngredients(text).findings)).toEqual(expected);
  });

  it("marks nothing when an animal ingredient cannot be located, instead of making it look fine", () => {
    expect(marked("Llet, sucre", [finding("llet"), finding("gelatine")])).toEqual([]);
  });

  it("does not mark vegan or doubtful ingredients, and loses no text", () => {
    const text = "Sucre, E471 (origen vegetal).";
    expect(markIngredients(text, [finding("E471", "ambiguous"), finding("sucre", "vegan")])).toEqual([{ text, marked: false }]);
    expect(markIngredients("a, llet, b", [finding("llet")]).map((part) => part.text).join("")).toBe("a, llet, b");
  });
});
