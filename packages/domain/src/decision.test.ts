import { describe, expect, it } from "vitest";
import { classifyDecision, ingredientParts, type DecisionAnswers } from "./decision.js";

const answers = (whole: Record<string, number>, parts: Record<string, Record<string, number>> = {}): DecisionAnswers => ({
  whole,
  parts: Object.entries(parts).map(([name, p]) => ({ name, p })),
});

describe("classifyDecision", () => {
  it("splits a list in any language and leaves the traces out", () => {
    expect(ingredientParts("Ingredients: cukier 12 %, miód (pszczeli). May contain milk.")).toEqual(["cukier", "miód", "pszczeli"]);
  });

  it("is never more than probably vegan from a list", () => {
    expect(classifyDecision("sugar, salt", answers({ vegan: 0.99 })).verdict).toBe("probably_vegan");
  });

  it("underlines what is animal, even when the whole list says vegan", () => {
    const result = classifyDecision("sugar, miód", answers({ vegan: 0.9 }, { sugar: { plant: 1 }, "miód": { secretion: 0.9 } }));
    expect(result.verdict).toBe("vegetarian");
    expect(result.findings.map((finding) => finding.matchedAlias)).toEqual(["miód"]);
  });

  it("does not turn a vegan list doubtful because of one doubtful ingredient", () => {
    expect(classifyDecision("flour, salt", answers({ vegan: 0.9 }, { flour: { either: 0.8 } })).verdict).toBe("probably_vegan");
  });

  it("says so when the list is not sure", () => {
    const result = classifyDecision("sugar, E471", answers({ unsure: 0.8 }, { E471: { either: 0.9 } }));
    expect(result.verdict).toBe("probably_vegetarian");
    expect(result.reason).toContain("E471");
  });

  it("is never positive when an answer is missing", () => {
    expect(classifyDecision("sugar, salt", answers({})).verdict).toBe("unknown");
  });

  it("calls flesh non-vegetarian", () => {
    expect(classifyDecision("beef, salt", answers({ slaughter: 1 }, { beef: { slaughter: 1 } })).reason).toBe("Contains Beef.");
  });
});

describe("classifyDecision with a list in several lines", () => {
  it("does not let one line's traces swallow the next", () => {
    expect(ingredientParts("sucre. Pot contenir llet\nsugar, whey")).toEqual(["sucre", "sugar", "whey"]);
    expect(ingredientParts("sugar\nmilk")).toEqual(["sugar", "milk"]);
  });
});
