import { afterEach, describe, expect, it, vi } from "vitest";
import type { MenuDraft, MenuSection } from "@vegan-tools/domain";
import { buildApp } from "./app.js";
import { generateOnce } from "./gemini.js";
import { GeminiMenuAnalyzer, type MenuAnalysisOptions, type MenuAnalyzer } from "./menu-analyzer.js";
import { wholeDishes } from "./partial-menu.js";
import { MemoryRepository } from "./store.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const dish = (name: string, verdict: string) => ({
  originalName: name, name, nameCa: name, description: "", descriptionCa: "", price: "9", verdict, reason: `${name} "as is" {x}`, reasonCa: name,
});
const answer = {
  isMenu: true,
  restaurantName: "Prova",
  originalLanguage: "ca",
  sections: [
    { name: "Tapas", nameCa: "Tapes", items: [dish("Escalivada", "vegan"), dish("Botifarra", "non_vegetarian")] },
    { name: "Desserts", nameCa: "Postres", items: [dish("Flam", "vegetarian")] },
  ],
};
const text = JSON.stringify(answer);

describe("wholeDishes", () => {
  it("gives only whole dishes, wherever the answer is cut", () => {
    const all = answer.sections.flatMap((section) => section.items);
    let most = 0;
    for (let length = 0; length <= text.length; length += 1) {
      const partial = wholeDishes(text.slice(0, length)) as typeof answer | undefined;
      const dishes = partial?.sections.flatMap((section) => section.items) ?? [];
      expect(dishes).toEqual(all.slice(0, dishes.length));
      expect(dishes.length).toBeGreaterThanOrEqual(most);
      most = dishes.length;
    }
    expect(most).toBe(3);
  });
});

/** Gemini's streamed answer, in pieces of 40 characters. `whole: false` drops the connection. */
function streamed(body: string, whole = true) {
  const pieces = body.match(/[\s\S]{1,40}/g) ?? [];
  const events = pieces.map((piece, index) => ({
    candidates: [{
      content: { role: "model", parts: [{ text: piece }] },
      ...(whole && index === pieces.length - 1 ? { finishReason: "STOP" } : {}),
    }],
  }));
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
    headers: { "content-type": "text/event-stream" },
  });
}

type Section = (typeof answer)["sections"][number];

/** `readings`: the sections that each question brings. The first is the menu; the others, what was missing. */
async function read(options: MenuAnalysisOptions, reviewRisk = "likely", readings: Array<Section[] | "fails"> = [answer.sections]) {
  const asked: string[] = [];
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.stubEnv("GOOGLE_API_KEY", "");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const body = String(init?.body);
    if (url.includes("streamGenerateContent")) return streamed(JSON.stringify({ ...answer, sections: readings[0] }));
    if (body.includes("have already been read")) {
      const sections = readings[asked.length + 1] ?? [];
      // A refusal that no other model would mend; each model is asked once.
      if (sections === "fails") return Response.json({ error: { code: 400, message: "bad request" } }, { status: 400 });
      asked.push(body);
      return Response.json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify({ ...answer, sections }) }] }, finishReason: "STOP" }] });
    }
    const ids = [...body.matchAll(/\\"id\\":\\"([^\\]+)/g)].map((match) => match[1]);
    const review = JSON.stringify(ids.map((id) => ({ id, risk: reviewRisk, kind: "slaughter", ingredient: "stock", reason: "Ask." })));
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ text: review }] }, finishReason: "STOP" }] });
  });
  const seen: Array<{ stage: string; sections: MenuSection[] }> = [];
  const menu = await new GeminiMenuAnalyzer().analyze(
    await new MemoryRepository().createMenu(),
    [{ filename: "carta", mimetype: "text/plain", buffer: Buffer.from("x") }],
    { ...options, onProgress: (progress) => seen.push(progress) },
  );
  return { menu, seen, asked };
}
const dishesOf = (sections: MenuSection[]) => sections.flatMap((section) => section.items);

describe("dishes shown while a menu is read", () => {
  it("arrive one after another and never say vegan before the second review", async () => {
    const { menu, seen } = await read({});
    expect(seen.map(({ stage, sections }) => `${stage} ${dishesOf(sections).length}`)).toEqual([
      "reading 1", "reading 2", "reading 3", "checking 3",
    ]);
    for (const { sections } of seen) {
      expect(dishesOf(sections)[0]).toMatchObject({ name: "Escalivada", verdict: "unknown", checking: true, reason: "" });
      expect(JSON.stringify(sections)).not.toMatch(/"(?:probably_)?vegan"/);
    }
    expect(dishesOf(seen[1]!.sections)[1]).toMatchObject({ verdict: "non_vegetarian" });
    // The review found meat stock: the dish never was vegan on screen.
    expect(dishesOf(menu.sections).map((item) => item.verdict)).toEqual(["unknown", "non_vegetarian", "vegetarian"]);
    expect(dishesOf(menu.sections).some((item) => item.checking)).toBe(false);
  });

  it("keep their id until the menu is ready", async () => {
    const { menu, seen } = await read({}, "none");
    const ids = dishesOf(menu.sections).map((item) => item.id);
    expect(dishesOf(seen.at(-1)!.sections).map((item) => item.id)).toEqual(ids);
    expect(dishesOf(seen[0]!.sections)[0]!.id).toBe(ids[0]);
    expect(dishesOf(menu.sections)[0]!.verdict).toBe("vegan");
  });

  it("say vegan at once in a 100 % vegan place, which has no second review", async () => {
    const { seen } = await read({ isVegan: true });
    expect(dishesOf(seen[0]!.sections)[0]).toMatchObject({ verdict: "vegan" });
  });
});

describe("a reading that stops before the end of the menu", () => {
  const [tapas, desserts] = answer.sections as [Section, Section];
  const names = (sections: MenuSection[]) => sections.map(({ name, items }) => `${name}: ${items.map((item) => item.name).join(", ")}`);

  it("is completed until nothing is missing, and the new vegan dishes are reviewed too", async () => {
    const { menu, seen, asked } = await read({}, "likely", [
      [{ ...tapas, items: [tapas.items[0]!] }],
      // It repeats one that was known.
      [{ ...tapas, items: [dish("ESCALIVADA", "vegan"), tapas.items[1]!, dish("Bravas", "vegan")] }],
      [desserts],
    ]);
    expect(names(menu.sections)).toEqual(["Tapas: Escalivada, Botifarra, Bravas", "Desserts: Flam"]);
    expect(dishesOf(menu.sections).map((item) => item.verdict)).toEqual(["unknown", "non_vegetarian", "unknown", "vegetarian"]);
    expect(asked).toHaveLength(3);
    expect(asked[1]).toContain("Bravas");
    expect(seen.filter(({ stage }) => stage === "checking").map(({ sections }) => dishesOf(sections).length)).toEqual([1, 3, 4]);
    for (const { sections } of seen) expect(JSON.stringify(sections)).not.toMatch(/"(?:probably_)?vegan"/);
    const ids = dishesOf(menu.sections).map((item) => item.id);
    expect(new Set(ids).size).toBe(4);
    expect(dishesOf(seen.at(-1)!.sections).map((item) => item.id)).toEqual(ids);
  });

  it("asks once when the menu is whole, and keeps it when the question fails", async () => {
    expect((await read({})).asked).toHaveLength(1);
    const { menu } = await read({}, "none", [answer.sections, "fails"]);
    expect(names(menu.sections)).toEqual(["Tapas: Escalivada, Botifarra", "Desserts: Flam"]);
  });

  it("does not ask for ever", async () => {
    const more = ["Un", "Dos", "Tres", "Quatre", "Cinc"].map((name) => [{ ...tapas, items: [dish(name, "unknown")] }]);
    const { menu } = await read({}, "none", [[tapas], ...more]);
    expect(dishesOf(menu.sections)).toHaveLength(5);
  });
});

describe("a streamed answer", () => {
  it("that is cut short is an error, not a short menu", async () => {
    const { GoogleGenAI } = await import("@google/genai");
    vi.stubGlobal("fetch", async () => streamed(text, false));
    const ai = new GoogleGenAI({ apiKey: "test" });
    await expect(generateOnce(ai, "test", { model: "gemini-3.5-flash-lite", contents: "x" }, () => {})).rejects.toThrow("cut short");
  });
});

describe("GET /v1/menus/analyses/:id while the menu is read", () => {
  async function start(finish: (menu: MenuDraft) => Promise<MenuDraft>) {
    const sections: MenuSection[] = [{ id: "s", name: "Tapas", items: [{
      id: "d", originalName: "Pa", name: "Pa", description: "", price: "", verdict: "unknown", reason: "", modifications: [], checking: true,
    }] }];
    let arrive = () => {};
    const analyzer: MenuAnalyzer = {
      async analyze(menu, _uploads, options) {
        await new Promise<void>((resolve) => { arrive = resolve; });
        options?.onProgress?.({ stage: "reading", sections });
        return finish(menu);
      },
    };
    const app = await buildApp({
      repo: new MemoryRepository(),
      menuAnalyzer: analyzer,
      menuSourceStore: { save: async () => [], read: async () => undefined },
    });
    const created = await app.inject({
      method: "POST",
      url: "/v1/menus/analyses",
      headers: { "content-type": "multipart/form-data; boundary=x" },
      payload: '--x\r\nContent-Disposition: form-data; name="files"; filename="menu.jpg"\r\nContent-Type: image/jpeg\r\n\r\nmenu\r\n--x--\r\n',
    });
    const draft = created.json<MenuDraft>();
    const poll = async (seen: number) => (await app.inject({
      method: "GET", url: `/v1/menus/analyses/${draft.id}?token=${encodeURIComponent(draft.editToken)}&seen=${seen}`,
    })).json<MenuDraft>();
    return { app, poll, arrive: () => arrive(), sections };
  }

  it("answers as soon as there is a new dish, and then with the finished menu", async () => {
    let finish = () => {};
    const { app, poll, arrive, sections } = await start(async (menu) => {
      await new Promise<void>((resolve) => { finish = resolve; });
      return { ...menu, status: "ready", sections };
    });
    const first = poll(0);
    setTimeout(arrive, 50);
    expect(await first).toMatchObject({ status: "processing", stage: "reading", sections: [{ items: [{ name: "Pa" }] }] });
    const last = poll(1);
    setTimeout(finish, 50);
    const ready = await last;
    expect(ready.status).toBe("ready");
    expect(ready.stage).toBeUndefined();
    await app.close();
  });

  it("keeps the dishes that arrived when the reading breaks, as a failed menu", async () => {
    const { app, poll, arrive } = await start(async () => { throw new Error("connection lost"); });
    const answered = poll(5);
    setTimeout(arrive, 50);
    expect(await answered).toMatchObject({ status: "failed", sections: [{ items: [{ name: "Pa", checking: true }] }] });
    await app.close();
  });
});
