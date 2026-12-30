import { afterEach, describe, expect, it, vi } from "vitest";
import { judgeDishes } from "./menu-judge.js";

const PHOTO = { filename: "carta.jpg", mimetype: "image/jpeg", buffer: Buffer.from("x") };
const dish = (name: string) => ({ section: "", name, price: "", text: "" });

/** `diet` answers what a dish is; `checks`, whether the menu calls it vegan or marks it with an allergen. */
function judgeAnswers(diet: Record<string, string>, checks: (instructions: string) => boolean | undefined) {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const { questions } = JSON.parse(String(init.body)) as { questions: Record<string, { instructions: string }> };
    const answers = Object.fromEntries(Object.entries(questions).flatMap(([id, { instructions }]) => {
      const name = instructions.match(/dish "(.*?)"/)![1]!;
      if (instructions.startsWith("On this menu")) return [[id, { probabilities: { [diet[name]!]: 1 } }]];
      const answer = checks(instructions);
      return answer === undefined ? [] : [[id, { probabilities: answer ? { yes: 1, no: 0 } : { yes: 0, no: 1 } }]];
    }));
    return new Response(JSON.stringify({ answers }));
  }));
}

describe("judgeDishes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("doubts a dish called vegan that has a milk icon, and no other", async () => {
    judgeAnswers({ Cheela: "vegan", Pulao: "probably_vegan", Papad: "probably_vegan", Raita: "vegetarian" }, (text) =>
      text.includes("allergen") ? /Cheela|Pulao/.test(text) : true);
    const judged = await judgeDishes(PHOTO, ["Cheela", "Pulao", "Papad", "Raita"].map(dish), "");
    expect(judged.map(({ verdict }) => verdict)).toEqual(["unknown", "unknown", "probably_vegan", "vegetarian"]);
    expect(judged[0]).toMatchObject({ animalAllergen: true, marked: false });
  });

  it("keeps a vegan dish without those icons, and what the menu says of it", async () => {
    judgeAnswers({ Falafel: "vegan" }, (text) => !text.includes("allergen"));
    expect(await judgeDishes(PHOTO, [dish("Falafel")], "")).toEqual([{ verdict: "vegan", onRequest: false, marked: true }]);
  });

  it("does not let cross-contamination notes change the diet of a dish", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const { questions } = JSON.parse(String(init.body)) as { questions: Record<string, { instructions: string }> };
      for (const { instructions } of Object.values(questions)) asked.push(instructions);
      const answers = Object.fromEntries(Object.keys(questions).map((id) => [id, { probabilities: { probably_vegetarian: 1 } }]));
      return new Response(JSON.stringify({ answers }));
    }));
    await judgeDishes(PHOTO, [dish("Patata fregida")], "");
    expect(asked.find((text) => text.startsWith("On this menu"))).toMatch(/cross-contamination/);
    expect(asked.find((text) => text.startsWith("On this menu"))).toMatch(/Only the ingredients of the dish decide/);
  });

  it("does not call a dish vegan when its icons could not be checked", async () => {
    judgeAnswers({ Falafel: "vegan" }, () => undefined);
    expect((await judgeDishes(PHOTO, [dish("Falafel")], ""))[0]!.verdict).toBe("probably_vegan");
  });
});
