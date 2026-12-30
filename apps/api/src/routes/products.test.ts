import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { MemoryRepository } from "../store.js";
import { rulesJudge } from "../rules-judge.test-helper.js";

const GTIN = "3017620422003";

function stubDatabases(found: Partial<Record<"food" | "beauty" | "products", object>>) {
  const hosts = { food: "openfoodfacts.org", beauty: "openbeautyfacts.org", products: "openproductsfacts.org" };
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    for (const [key, host] of Object.entries(hosts)) {
      const product = found[key as keyof typeof hosts];
      if (url.includes(host) && product) {
        return new Response(JSON.stringify({ status: 1, product }), { status: 200 });
      }
    }
    return new Response(JSON.stringify({ status: 0 }), { status: 404 });
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe("GET /v1/products/:gtin across the Open Facts databases", () => {
  it("answers from the one database that has the barcode, without waiting for the others", async () => {
    // Open Facts files a barcode in a single database; the others say "different product type".
    stubDatabases({ food: { product_name: "Oat drink", ingredients_text: "water, oats", labels_tags: ["en:vegan"] } });
    const known = globalThis.fetch;
    vi.stubGlobal("fetch", (input: string | URL | Request) =>
      String(input).includes("openfoodfacts") ? known(input) : new Promise(() => {}));
    const app = await buildApp({ repo: new MemoryRepository() });
    const res = await app.inject({ method: "GET", url: `/v1/products/${GTIN}` });
    expect(res.json()).toMatchObject({ productName: "Oat drink", category: "food" });
    await app.close();
  });

  it("identifies other products without guessing a verdict", async () => {
    stubDatabases({ products: { product_name: "Leather boots", brands: "Brand" } });
    const app = await buildApp({ repo: new MemoryRepository() });
    const res = await app.inject({ method: "GET", url: `/v1/products/${GTIN}` });
    expect(res.json()).toMatchObject({ productName: "Leather boots", category: "other", verdict: "unknown" });
    await app.close();
  });

  it("returns an unknown result when no database knows the barcode", async () => {
    stubDatabases({});
    const app = await buildApp({ repo: new MemoryRepository() });
    const res = await app.inject({ method: "GET", url: `/v1/products/${GTIN}` });
    expect(res.json()).toMatchObject({ verdict: "unknown", assurance: "unverified" });
    await app.close();
  });

  it("judges an object by its name when the web search fails, and a food never", async () => {
    const judged = { subject: "other", title: "", verdict: "probably_vegan", reason: "", concerns: [], alternatives: [], findings: [], traces: [], sources: [], assurance: "unverified" };
    const analyzeText = vi.fn().mockResolvedValue(judged);
    const analyzer = { analyzeImage: vi.fn(), analyzeText, findBrandEthics: vi.fn(), researchProduct: vi.fn().mockRejectedValue(new Error("quota")), researchLink: vi.fn() };
    const app = await buildApp({ repo: new MemoryRepository(), universalAnalyzer: analyzer });
    stubDatabases({ products: { product_name: "Zelda", brands: "Nintendo" } });
    expect((await app.inject({ method: "GET", url: `/v1/products/${GTIN}` })).json()).toMatchObject({ verdict: "probably_vegan", definitive: false });
    expect(analyzeText).toHaveBeenCalledWith({ text: "Zelda. Nintendo" }, "en");
    analyzeText.mockClear();
    stubDatabases({ food: { product_name: "Biscuits" } });
    expect((await app.inject({ method: "GET", url: `/v1/products/${GTIN}` })).json()).toMatchObject({ verdict: "unknown" });
    expect(analyzeText).not.toHaveBeenCalled();
    await app.close();
  });

  it("answers a second query for the same barcode from the database, without asking the Open Facts databases again", async () => {
    stubDatabases({ food: { product_name: "Oat drink", ingredients_text: "water, oats", labels_tags: ["en:vegan"] } });
    const repo = new MemoryRepository();
    const app = await buildApp({ repo, ingredientJudge: rulesJudge });
    const first = await app.inject({ method: "GET", url: `/v1/products/${GTIN}` });
    expect(first.json().verdict).not.toBe("unknown");
    const calls = vi.mocked(globalThis.fetch).mock.calls.length;
    const second = await app.inject({ method: "GET", url: `/v1/products/${GTIN}` });
    expect(second.json()).toEqual(first.json());
    expect(vi.mocked(globalThis.fetch).mock.calls.length).toBe(calls);
    await app.close();
  });

  it("does not cache a product when the web search fails, so it is retried", async () => {
    stubDatabases({ food: { product_name: "Face fluid" } });
    const repo = new MemoryRepository();
    const researchProduct = vi.fn().mockRejectedValue(new Error("quota"));
    const analyzer = { analyzeImage: vi.fn(), analyzeText: vi.fn(), findBrandEthics: vi.fn(), researchProduct, researchLink: vi.fn() };
    const app = await buildApp({ repo, universalAnalyzer: analyzer });
    await app.inject({ method: "GET", url: `/v1/products/${GTIN}` });
    await app.inject({ method: "GET", url: `/v1/products/${GTIN}` });
    expect(researchProduct).toHaveBeenCalledTimes(2);
    await app.close();
  });
});
