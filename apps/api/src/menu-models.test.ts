import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiMenuAnalyzer } from "./menu-analyzer.js";
import { CAREFUL_MENU_MODELS, MENU_MODELS } from "./gemini-models.js";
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
  it("uses the cheapest one for a single photo", async () => {
    expect(await firstModelFor(1)).toBe(MENU_MODELS[0]);
  });

  it("uses the careful one for several photos, where the cheapest skipped dishes", async () => {
    expect(await firstModelFor(2)).toBe(CAREFUL_MENU_MODELS[0]);
  });
});
