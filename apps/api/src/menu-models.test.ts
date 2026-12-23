import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiMenuAnalyzer } from "./menu-analyzer.js";
import { MemoryRepository } from "./store.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function firstModelFor(photos: number) {
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.stubEnv("GOOGLE_API_KEY", "");
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    asked.push(input instanceof Request ? input.url : String(input));
    return new Response(JSON.stringify({ error: { code: 400, message: "stop here" } }), { status: 400 });
  });
  const menu = await new MemoryRepository().createMenu();
  const uploads = Array.from({ length: photos }, () => ({ filename: "carta", mimetype: "image/png", buffer: Buffer.from("x") }));
  await new GeminiMenuAnalyzer().analyze(menu, uploads as never).catch(() => undefined);
  return /models\/([^:]+):/.exec(asked[0] ?? "")?.[1];
}

describe("model that reads a menu", () => {
  it("is the one that does not stop halfway, with one photo or several", async () => {
    expect(await firstModelFor(1)).toBe("gemini-3.5-flash-lite");
    expect(await firstModelFor(2)).toBe("gemini-3.5-flash-lite");
  });
});

describe("dishes read", () => {
  async function read(mimetype: string, items: object[]) {
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubEnv("GOOGLE_API_KEY", "");
    const text = JSON.stringify({ isMenu: true, restaurantName: "Prova", originalLanguage: "ca", sections: [{ name: "Tapas", nameCa: "Tapes", items }] });
    vi.stubGlobal("fetch", async () => Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] }));
    const menu = await new MemoryRepository().createMenu();
    return new GeminiMenuAnalyzer().analyze(menu, [{ filename: "carta", mimetype, buffer: Buffer.from("x") }]);
  }
  const dish = { originalName: "Botifarra", name: "Sausage", nameCa: "Botifarra", description: "", descriptionCa: "", price: "9", verdict: "non_vegetarian", reason: "Pork", reasonCa: "Porc", sourcePage: 3 };

  it("keep the page they are on, when the menu has pages", async () => {
    expect((await read("application/pdf", [dish])).sections[0]!.items[0]!.sourcePage).toBe(3);
    expect((await read("text/plain", [dish])).sections[0]!.items[0]!.sourcePage).toBeUndefined();
    expect((await read("application/pdf", [{ ...dish, sourcePage: 0 }])).sections[0]!.items[0]!.sourcePage).toBeUndefined();
  });

  it("must exist: an empty menu is a failed reading", async () => {
    await expect(read("application/pdf", [])).rejects.toThrow("No dishes could be read");
  });
});
