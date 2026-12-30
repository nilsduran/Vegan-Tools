import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOT_A_MENU_ERROR, type MenuDraft } from "@vegan-tools/domain";
import { DailyLimitError } from "./gemini-budget.js";
import { imageSize, parseCopy, type CopiedDish, type MenuCopy } from "./menu-copy.js";
import { dietOf, type Judgement } from "./menu-judge.js";
import { doubtVagueDishes } from "./menu-verification.js";
import { chat } from "./openrouter.js";
import { veganMarksInPdf } from "./pdf-marks.js";
import { StepMenuAnalyzer } from "./step-menu-analyzer.js";

vi.mock("./pdf-marks.js", () => ({ veganMarksInPdf: vi.fn(async (_file: Buffer, dishes: unknown[]) => dishes.map(() => undefined)) }));

const DRAFT: MenuDraft = {
  id: "menu", editToken: "token", status: "processing", restaurantName: "", sourceLabel: "Uploaded menu", sourceFiles: [],
  sourceCapturedAt: "2026-12-29", originalLanguage: "unknown", sections: [], createdAt: "2026-12-29", originalDeleteAt: "2027-01-29",
};
const TEXT = { filename: "menu.txt", mimetype: "text/plain", buffer: Buffer.from("menu") };
const PHOTO = { filename: "menu.jpg", mimetype: "image/jpeg", buffer: Buffer.from("photo") };

const dish = (name: string, text = "", section = "Plats"): CopiedDish => ({ section, name, price: "9 €", text });
const copyOf = (dishes: CopiedDish[], more: Partial<MenuCopy> = {}): MenuCopy =>
  ({ isMenu: true, restaurantName: "Can Prova", legend: "", dishes, ...more });
const is = (verdict: Judgement["verdict"], more: Partial<Judgement> = {}): Judgement => ({ verdict, onRequest: false, marked: false, ...more });

function setup(copies: Array<MenuCopy | Error>, judgements: Record<string, Judgement> | Error = {}, leftOut: { without?: string; withoutCa?: string } = {}) {
  const before = { analyze: vi.fn(async () => ({ ...DRAFT, restaurantName: "before" })) };
  let next = 0;
  const copy = vi.fn(async () => {
    const answer = copies[next++]!;
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const judge = vi.fn(async (_upload: unknown, dishes: CopiedDish[]) => {
    if (judgements instanceof Error) throw judgements;
    return dishes.map(({ name }) => judgements[name] ?? is("unknown"));
  });
  const translate = vi.fn(async (texts: Array<{ name: string; text: string }>) =>
    texts.map(({ name, text }) => ({ name: `en ${name}`, nameCa: `ca ${name}`, description: text && `en ${text}`, descriptionCa: text && `ca ${text}`, ...leftOut })));
  return { analyzer: new StepMenuAnalyzer(before, { copy, judge, translate }), before, judge };
}

beforeEach(() => {
  vi.stubEnv("OPENROUTER_API_KEY", "test");
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("StepMenuAnalyzer", () => {
  it("joins what is copied, judged and translated", async () => {
    const { analyzer } = setup([copyOf([dish("Amanida", "tomàquet"), dish("Vedella")])], { Amanida: is("vegan"), Vedella: is("non_vegetarian") });
    const menu = await analyzer.analyze(DRAFT, [TEXT]);
    expect(menu).toMatchObject({ status: "ready", restaurantName: "Can Prova" });
    expect(menu.sections).toHaveLength(1);
    expect(menu.sections[0]).toMatchObject({ name: "en Plats", nameCa: "ca Plats" });
    expect(menu.sections[0]!.items).toMatchObject([
      { originalName: "Amanida", name: "en Amanida", nameCa: "ca Amanida", descriptionCa: "ca tomàquet", price: "9 €", verdict: "vegan" },
      { originalName: "Vedella", verdict: "non_vegetarian" },
    ]);
    expect(menu.sections[0]!.items[0]).not.toHaveProperty("checking", true);
  });

  it("does not call vegan a dish without the vegan mark that the PDF has next to others", async () => {
    const dishes = [dish("Hummus"), dish("Som tam"), dish("Hamburguesa vegana"), dish("Vedella"), dish("Sopa")];
    const { analyzer } = setup([copyOf(dishes)], {
      Hummus: is("vegan", { marked: true }), "Som tam": is("vegan", { marked: true }), "Hamburguesa vegana": is("vegan"), Vedella: is("non_vegetarian"), Sopa: is("vegan"),
    });
    vi.mocked(veganMarksInPdf).mockResolvedValueOnce([true, false, false, false, undefined]);
    const menu = await analyzer.analyze(DRAFT, [{ filename: "menu.pdf", mimetype: "application/pdf", buffer: Buffer.from("pdf") }]);
    expect(menu.sections[0]!.items.map(({ verdict }) => verdict)).toEqual(["vegan", "unknown", "vegan", "non_vegetarian", "vegan"]);
    expect(menu.sections[0]!.items[1]!.reasonCa).toBe("La carta marca els plats vegans i aquest no porta la marca: pregunta-ho al personal.");
  });

  it("does not take only the judge's word that a dish that often has something animal is marked as vegan", async () => {
    const somTam = dish("Som Tam", "Papaya verde, hortalizas frescas, cacahuetes y zumo de lima");
    const dishes = [somTam, dish("Hummus"), dish("Croquetes veganes"), dish("Croquetes"), dish("Pad thai", "amb ou")];
    const marked = is("vegan", { marked: true });
    const judged = { "Som Tam": marked, Hummus: marked, "Croquetes veganes": marked, Croquetes: marked, "Pad thai": marked };
    const PDF = { filename: "menu.pdf", mimetype: "application/pdf", buffer: Buffer.from("pdf") };
    const verdicts = async (upload: typeof PDF) =>
      (await setup([copyOf(dishes)], judged).analyzer.analyze(DRAFT, [upload])).sections[0]!.items.map(({ verdict }) => verdict);

    // The text of this PDF is drawn, so its icons cannot be looked for: the mock answers undefined.
    expect(await verdicts(PDF)).toEqual(["unknown", "vegan", "vegan", "unknown", "vegetarian"]);
    expect(await verdicts(PHOTO)).toEqual(["unknown", "vegan", "vegan", "unknown", "vegetarian"]);
    expect(await verdicts(TEXT)).toEqual(["vegan", "vegan", "vegan", "vegan", "vegetarian"]);
    vi.mocked(veganMarksInPdf).mockResolvedValueOnce([false, true, true, true, undefined]);
    expect(await verdicts(PDF)).toEqual(["unknown", "vegan", "vegan", "vegan", "vegetarian"]);
  });

  it("shows the dishes without a verdict until they are judged, with the same ids", async () => {
    const { analyzer } = setup([copyOf([dish("Amanida")])], { Amanida: is("vegan") });
    const onProgress = vi.fn();
    const menu = await analyzer.analyze(DRAFT, [TEXT], { onProgress });
    const shown = onProgress.mock.calls.at(-1)![0].sections[0].items[0];
    expect(shown).toMatchObject({ verdict: "unknown", checking: true });
    expect(menu.sections[0]!.items[0]!.id).toBe(shown.id);
  });

  it("lowers a dish that the judge calls vegan and says it has cheese", async () => {
    const { analyzer } = setup([copyOf([dish("Amanida", "amb formatge")])], { Amanida: is("vegan") });
    expect((await analyzer.analyze(DRAFT, [TEXT])).sections[0]!.items[0]!.verdict).toBe("vegetarian");
  });

  it("believes that a croquette is vegan only when the menu says so", async () => {
    const { analyzer } = setup([copyOf([dish("Croquetes"), dish("Croquetes de bolets")])], {
      Croquetes: is("vegan"), "Croquetes de bolets": is("vegan", { marked: true }),
    });
    const { sections } = await analyzer.analyze(DRAFT, [TEXT]);
    expect(doubtVagueDishes(sections)[0]!.items.map(({ verdict }) => verdict)).toEqual(["probably_vegan", "vegan"]);
  });

  it("keeps the vegan version that the menu offers", async () => {
    const { analyzer } = setup([copyOf([dish("Pizza", "opció vegana")])], { Pizza: is("probably_vegetarian", { onRequest: true }) });
    expect((await analyzer.analyze(DRAFT, [TEXT])).sections[0]!.items[0]).toMatchObject({ verdict: "probably_vegetarian", modifiableTo: "vegan" });
  });

  it("suggests leaving out what the translator points at, only in dishes without meat or fish", async () => {
    const { analyzer } = setup(
      [copyOf([dish("Margherita"), dish("Amanida amb pernil"), dish("Marinara")])],
      { Margherita: is("vegetarian"), "Amanida amb pernil": is("non_vegetarian"), Marinara: is("vegan") },
      { without: "Without the cheese", withoutCa: "Sense formatge" },
    );
    const items = (await analyzer.analyze(DRAFT, [TEXT])).sections[0]!.items;
    expect(items[0]!.modifications).toEqual([{ target: "vegan", note: "Without the cheese", noteCa: "Sense formatge", suggested: true }]);
    expect(items[0]!.modifiableTo).toBeUndefined();
    expect(items[1]!.modifications).toEqual([]);
    expect(items[2]!.modifications).toEqual([]);
    expect(items[0]).not.toHaveProperty("without");
  });

  it("does not ask the judge about a 100% vegan place", async () => {
    const { analyzer, judge } = setup([copyOf([dish("Quatre formatges")])]);
    expect((await analyzer.analyze(DRAFT, [TEXT], { isVegan: true })).sections[0]!.items[0]!.verdict).toBe("vegan");
    expect(judge).not.toHaveBeenCalled();
  });

  it("takes once a dish that is in a photo and in the text, and skips the file without a menu", async () => {
    const { analyzer } = setup([copyOf([dish("Amanida"), dish("Sopa")]), copyOf([dish("AMANIDA")]), copyOf([], { isMenu: false })]);
    const { sections } = await analyzer.analyze(DRAFT, [PHOTO, PHOTO, TEXT]);
    expect(sections.flatMap(({ items }) => items).map(({ originalName, sourcePage }) => [originalName, sourcePage])).toEqual([["Amanida", 1], ["Sopa", 1]]);
  });

  it("reads the menu as before when the judge fails, or without the key", async () => {
    const failing = setup([copyOf([dish("Amanida")])], new Error("503"));
    expect((await failing.analyzer.analyze(DRAFT, [TEXT])).restaurantName).toBe("before");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    const { analyzer, judge } = setup([copyOf([dish("Amanida")])]);
    expect((await analyzer.analyze(DRAFT, [TEXT])).restaurantName).toBe("before");
    expect(judge).not.toHaveBeenCalled();
  });

  it("does not pay for another reading of what is not a menu, or over the daily limit", async () => {
    const notMenu = setup([copyOf([], { isMenu: false })]);
    await expect(notMenu.analyzer.analyze(DRAFT, [TEXT])).rejects.toThrow(NOT_A_MENU_ERROR);
    const noMoney = setup([new DailyLimitError()]);
    await expect(noMoney.analyzer.analyze(DRAFT, [TEXT])).rejects.toBeInstanceOf(DailyLimitError);
    expect(notMenu.before.analyze).not.toHaveBeenCalled();
    expect(noMoney.before.analyze).not.toHaveBeenCalled();
  });
});

describe("the copy of a menu", () => {
  it("reads its lines", () => {
    expect(parseCopy("RESTAURANT: Can Prova\nLEGEND: V vegà\n@ 2\n# Entrants\nname|price|text\nHummus|6,5|cigrons | V\nPa|-|-\nfrase solta")).toEqual({
      isMenu: true, restaurantName: "Can Prova", legend: "V vegà",
      dishes: [
        { section: "Entrants", name: "Hummus", price: "6,5", text: "cigrons V", page: 2 },
        { section: "Entrants", name: "Pa", price: "", text: "", page: 2 },
      ],
    });
    expect(parseCopy("NOT A MENU").isMenu).toBe(false);
  });

  it("joins the prices of a dish that comes twice", () => {
    expect(parseCopy("# Tapes\nBraves|5,90|-\nBraves|7,50|-\nBraves|7,50|picants").dishes.map(({ price }) => price)).toEqual(["5,90 / 7,50", "7,50"]);
  });

  it("knows the size of a photo", () => {
    const png = Buffer.alloc(30);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(490, 16);
    png.writeUInt32BE(800, 20);
    expect(imageSize(png)).toEqual({ width: 490, height: 800 });
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x03, 0x20, 0x04, 0xb0, 3, 0, 0]);
    expect(imageSize(jpeg)).toEqual({ width: 1200, height: 800 });
    expect(imageSize(Buffer.from("RIFF"))).toBeUndefined();
  });
});

describe("dietOf", () => {
  it("calls a dish vegan only when it is sure", () => {
    expect(dietOf({ vegan: 0.8, vegetarian: 0.2 }).verdict).toBe("vegan");
    expect(dietOf({ vegan: 0.4, probably_vegan: 0.4 }).verdict).toBe("probably_vegan");
    expect(dietOf({ vegan: 0.6, vegetarian: 0.4 }).verdict).toBe("unknown");
    expect(dietOf({}).verdict).toBe("unknown");
  });

  it("does not call vegan what has to be asked for", () => {
    expect(dietOf({ vegan_on_request: 0.7, non_vegetarian: 0.2, vegan: 0.1 })).toEqual({ verdict: "non_vegetarian", onRequest: true });
    expect(dietOf({ vegan_on_request: 0.95, vegan: 0.05 })).toEqual({ verdict: "unknown", onRequest: true });
  });
});

describe("chat", () => {
  const streamed = (...lines: string[]) => vi.stubGlobal("fetch", vi.fn(async () => new Response(lines.map((line) => `data: ${line}\n\n`).join(""))));
  const request = { feature: "test", model: "deepseek/x", content: "hi", maxTokens: 10, timeoutMs: 1_000 };

  it("gives the answer while it is written", async () => {
    streamed('{"choices":[{"delta":{"content":"a"}}]}', '{"choices":[{"delta":{"content":"b"},"finish_reason":"stop"}]}', '{"choices":[],"usage":{"prompt_tokens":1,"completion_tokens":2}}', "[DONE]");
    const onText = vi.fn();
    expect(await chat({ ...request, onText })).toBe("ab");
    expect(onText.mock.calls).toEqual([["a"], ["ab"]]);
  });

  it("fails when the answer is cut short", async () => {
    streamed('{"choices":[{"delta":{"content":"a"},"finish_reason":"length"}]}');
    await expect(chat(request)).rejects.toThrow("cut short");
  });
});
