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
