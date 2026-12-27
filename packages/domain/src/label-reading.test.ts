import { describe, expect, it } from "vitest";
import { classifyLabel, classifyLabelWords, LABEL_NOT_COPIED } from "./label-reading.js";
import type { LabelReading } from "./schemas.js";

const read = (text: string, found: Partial<LabelReading> = {}): LabelReading => ({
  text, slaughter: [], secretion: [], unsure: [], unknown: [], ...found,
});
const verdictOf = (text: string, found?: Partial<LabelReading>) => classifyLabel(text, read(text, found)).verdict;

describe("classifyLabel (the photo reading and the rules decide together)", () => {
  it("is not vegan when the reading finds an animal ingredient the rules miss", () => {
    const lard = classifyLabel("Fariña de trigo, auga, unto, sal", read("Fariña de trigo, auga, unto, sal", { slaughter: ["unto"] }));
    expect(lard).toMatchObject({ verdict: "non_vegetarian", reason: "Contains Unto.", definitive: true });
    expect(lard.findings).toMatchObject([{ name: "Unto", matchedAlias: "unto", status: "non_vegetarian" }]);
    expect(verdictOf("Harina, azucar, mante quilla, sal", { secretion: ["mante quilla"] })).toBe("vegetarian");
  });

  it("names an ingredient once when both find it, and keeps the strictest answer", () => {
    const text = "Wheat flour, butter, isinglass";
    const both = classifyLabel(text, read(text, { slaughter: ["isinglass"], secretion: ["butter"] }));
    expect(both.verdict).toBe("non_vegetarian");
    expect(both.findings.filter((finding) => finding.matchedAlias.toLowerCase() === "butter")).toHaveLength(1);
  });

  it("asks to check the word when only the rules see an animal: never vegan, never a flat no", () => {
    const text = "Yaourt végétal de soja, sucre, beurre";
    const doubt = classifyLabel(text, read(text));
    expect(doubt.verdict).toBe("unknown");
    expect(doubt.reason).toContain("Butter");
    expect(doubt.definitive).toBe(false);
    expect(doubt.findings.every((finding) => finding.status === "ambiguous")).toBe(true);
  });

  it("does not know when words were not understood", () => {
    const text = "Sucre, xqzt, sal";
    expect(classifyLabel(text, read(text, { unknown: ["xqzt"] }))).toMatchObject({ verdict: "unknown", reason: expect.stringContaining("Xqzt") });
  });

  it("lets the rules decide about additives of either origin", () => {
    expect(verdictOf("Cocoa mass, sugar, emulsifier (soya lecithin)", { unsure: ["soya lecithin"] })).toBe("probably_vegan");
    expect(verdictOf("Wheat flour, water, emulsifier (E471)")).toBe("probably_vegetarian");
  });

  it("reads languages the rules do not cover, doubts included", () => {
    const dutch = "Tarwebloem, water, gist, zout, zonnebloemolie";
    expect(classifyLabel(dutch).verdict).toBe("unknown");
    expect(verdictOf(dutch)).toBe("probably_vegan");
    expect(verdictOf(`${dutch}, reuzel`, { slaughter: ["reuzel"] })).toBe("non_vegetarian");
    expect(verdictOf(`${dutch}, glycerine van onbekende oorsprong`, { unsure: ["glycerine"] })).toBe("probably_vegetarian");
  });

  it("does not count traces as ingredients", () => {
    const text = "Cocoa mass, sugar. May contain milk.";
    const result = classifyLabel(text, read(text, { secretion: ["milk"] }));
    expect(result).toMatchObject({ verdict: "probably_vegan", traces: ["milk"] });
  });

  it("keeps what the photo showed after a correction, while the word is still there", () => {
    const reading = read("Fariña, auga, unto, sa1", { slaughter: ["unto"] });
    expect(classifyLabel("Fariña, auga, unto, sal", reading).verdict).toBe("non_vegetarian");
    expect(classifyLabel("Fariña, auga, sal", reading).verdict).toBe("probably_vegan");
  });

  it("does not soften an animal ingredient that was typed after the photo", () => {
    expect(classifyLabel("Flour, sugar, butter", read("Flour, sugar")).verdict).toBe("vegetarian");
    expect(classifyLabel("Tarwebloem, zout", read("Tarwebloem, z0ut")).verdict).toBe("unknown");
  });

  it("is the rules alone without a reading, and never a definitive vegan", () => {
    expect(classifyLabel("Wheat flour, butter").verdict).toBe("vegetarian");
    expect(classifyLabel("", read("")).verdict).toBe("unknown");
    expect(verdictOf("Water, sugar")).toBe("probably_vegan");
  });
});

describe("classifyLabelWords (the list itself could not be copied)", () => {
  const words = (found: Partial<LabelReading> = {}) => classifyLabelWords(read("", found));

  it("names the animal ingredients that were seen", () => {
    expect(words({ slaughter: ["THON"], secretion: ["ŒUF"] }).verdict).toBe("non_vegetarian");
    const biscuit = words({ secretion: ["LAIT en poudre", "miel"], unsure: ["émulsifiants"] });
    expect(biscuit.verdict).toBe("vegetarian");
    expect(biscuit.findings.length).toBeGreaterThan(1);
  });

  it("is never positive without the list, whatever the reading says", () => {
    for (const found of [{}, { unsure: ["E471"] }, { unknown: ["ferments"] }, { unsure: ["sucre"] }, { unsure: ["lait"] }]) {
      expect(words(found)).toMatchObject({ verdict: "unknown", reason: LABEL_NOT_COPIED, definitive: false });
    }
  });
});
