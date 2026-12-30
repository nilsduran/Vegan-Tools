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

describe("markIngredients with what the model judged", () => {
  const part = (alias: string) => ({ id: `part:${alias}`, name: alias, matchedAlias: alias, status: "vegetarian" as const, reason: "", substitutions: [] });
  const marked = (text: string, alias: string) => markIngredients(text, [part(alias)]).filter((piece) => piece.marked).map((piece) => piece.text);

  it("marks an ingredient in a language the rules do not know", () => {
    expect(marked("cukier, miód 12 %, sól", "miód")).toEqual(["miód"]);
  });

  it("marks only the whole ingredient", () => {
    expect(marked("llet de coco, llet", "llet")).toEqual(["llet"]);
  });
});
