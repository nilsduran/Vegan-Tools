import { describe, expect, it } from "vitest";
import { classifyIngredients } from "./classifier.js";

const status = (text: string) => classifyIngredients(text, { assurance: "unverified" }).verdict;

describe("animal ingredients printed on a label (issue 52)", () => {
  it.each(["pepsin", "castoreum", "ox bile", "water, pepsina"])("reads %s as animal", (text) => {
    expect(status(text)).toBe("non_vegetarian");
  });

  it.each(["rennet", "présure", "E627", "E631", "E640", "chitosan", "guanine", "squalane", "keratin", "silk protein"])(
    "does not call %s vegan",
    (text) => {
      expect(["probably_vegan", "vegan"]).not.toContain(status(text));
    },
  );

  it.each(["corn silk", "silken tofu", "water, microbial rennet", "glycine max"])("leaves %s alone", (text) => {
    expect(status(text)).toBe("probably_vegan");
  });
});
