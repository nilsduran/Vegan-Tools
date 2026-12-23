import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";
import type { TokenVerifier } from "./auth.js";
import { htmlElements } from "./html-scan.js";
import type { MenuAnalyzer } from "./menu-analyzer.js";
import { extractVisibleText, readAtMost, type MenuDiscoverer } from "./menu-discovery.js";
import { MemoryRestaurantMenuCache } from "./restaurant-menu-cache.js";
import { MemoryRepository } from "./store.js";

/** "Bearer ana" is the account "ana"; any other token is nobody. */
const verifyToken: TokenVerifier = async (token) =>
  token === "ana" || token === "biel" ? { id: token, name: token } : undefined;
const ana = { authorization: "Bearer ana" };
const biel = { authorization: "Bearer biel" };

const analyzer: MenuAnalyzer = {
  async analyze(menu) {
    return {
      ...menu,
      status: "ready",
      sections: [{
        id: "s",
        name: "Mains",
        items: [{ id: "d", originalName: "Beef", name: "Beef", description: "", price: "", verdict: "non_vegetarian", reason: "beef", modifications: [] }],
      }],
    };
  },
};

const restaurant = {
  id: "node-123",
  name: "Some Place",
  address: "Somewhere 1",
  latitude: 41,
  longitude: 2,
  mapUrl: "https://example.org/map",
  provider: "openstreetmap" as const,
};

function upload(mimetype: string, headers: Record<string, string> = {}) {
  const part = (disposition: string, type: string, value: string) =>
    `--b\r\nContent-Disposition: form-data; ${disposition}\r\n${type}\r\n${value}\r\n`;
  return {
    method: "POST" as const,
    url: "/v1/menus/analyses",
    headers: { ...headers, "content-type": "multipart/form-data; boundary=b" },
    payload: `${part('name="restaurant"', "", JSON.stringify(restaurant))}${part('name="files"; filename="m"', `Content-Type: ${mimetype}\r\n`, "x")}--b--\r\n`,
  };
}

async function testApp(deps: Parameters<typeof buildApp>[0] = {}) {
  const repo = new MemoryRepository();
  const cache = new MemoryRestaurantMenuCache();
  const app = await buildApp({ repo, restaurantMenuCache: cache, menuAnalyzer: analyzer, verifyToken, ...deps });
  return { app, repo, cache };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("security", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("needs an account to change a published menu, and a reanalysis keeps it published", async () => {
    const { app, repo } = await testApp();
    const created = (await app.inject(upload("image/jpeg"))).json() as { id: string; editToken: string };
    await settle();
    const published = (await repo.publishMenu(created.id, created.editToken))!;
    const slug = published.publicSlug!;

    const feedback = { method: "POST" as const, url: `/v1/menus/${slug}/dishes/d/feedback`, payload: { verdict: "vegan" } };
    expect((await app.inject(feedback)).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: `/v1/menus/${slug}/notes`, payload: { rawNotes: "hi" } })).statusCode).toBe(401);
    expect((await repo.getPublicMenu(slug))!.sections[0]!.items[0]!.verdict).toBe("non_vegetarian");

    expect((await app.inject({ ...feedback, headers: ana })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: `/v1/menus/${slug}/reanalyze`, headers: biel })).statusCode).toBe(200);
    expect(await repo.getPublicMenu(slug)).toBeDefined();
    await app.close();
  });

  it("shares an uploaded menu only when an account sends it, and refuses other file types", async () => {
    const { app, cache } = await testApp();
    expect((await app.inject(upload("text/html", ana))).statusCode).toBe(400);

    await app.inject(upload("image/jpeg"));
    await settle();
    expect(await cache.get(restaurant)).toBeUndefined();

    await app.inject(upload("image/jpeg", ana));
    await settle();
    expect(await cache.get(restaurant)).toBeDefined();
    await app.close();
  });

  it("shares a menu read for a visitor only from the website the server knows", async () => {
    const discoverer: MenuDiscoverer = {
      async discover(websiteUrl) {
        return { sourceUrl: websiteUrl, upload: { filename: "m.txt", mimetype: "text/plain", buffer: Buffer.from("menu") } };
      },
    };
    const { app, cache } = await testApp({ menuDiscoverer: discoverer });
    const { FEATURED_RESTAURANTS } = await import("@vegan-tools/domain");
    const { CURATED_MENUS } = await import("./curated-menus.js");
    const { isPlausibleOfficialWebsite } = await import("./restaurant-website-finder.js");
    // One whose menu is not already curated, so it has to be read from its website.
    const curated = FEATURED_RESTAURANTS.find(
      (r) => r.websiteUrl && !CURATED_MENUS[r.id] && isPlausibleOfficialWebsite(r.websiteUrl),
    )!;
    const discover = async (websiteUrl: string) => {
      const answer = await app.inject({ method: "POST", url: "/v1/menus/discover", payload: { restaurant: curated, websiteUrl } });
      expect(answer.statusCode).toBe(202);
      await settle();
    };

    await discover("https://attacker.example/menu");
    expect(await cache.list()).toEqual([]);
    await discover(curated.websiteUrl!);
    expect(await cache.list()).toHaveLength(1);
    await app.close();
  });

  it("does not let a client pick the address its rate limit counts against", async () => {
    const { app } = await testApp({ disableRateLimit: false, rateLimitMax: 2 });
    const codes: number[] = [];
    for (const ip of ["9.9.9.1", "9.9.9.2", "9.9.9.3"]) {
      codes.push((await app.inject({ url: "/", headers: { "x-forwarded-for": ip, "cf-connecting-ip": ip } })).statusCode);
    }
    expect(codes).toEqual([200, 200, 429]);

    vi.stubEnv("RENDER", "true");
    const edge = await app.inject({ url: "/", headers: { "cf-connecting-ip": "9.9.9.4" } });
    expect(edge.statusCode).toBe(200);
    await app.close();
  });

  it("closes a place only when two accounts report it", async () => {
    const { app } = await testApp();
    const report = (headers: typeof ana) =>
      app.inject({ method: "POST", url: "/v1/restaurants/node-987654/edit", headers, payload: { permanentlyClosed: true } });
    expect((await report(ana)).json()).toMatchObject({ closed: false });
    expect((await report(ana)).json()).toMatchObject({ closed: false });
    expect((await report(biel)).json()).toMatchObject({ closed: true });
    await app.close();
  });

  it("never lets one account's evidence make a product more permissive", async () => {
    const { app, repo } = await testApp();
    const send = (ingredientsText: string) =>
      app.inject({ method: "POST", url: "/v1/products/4006381333931/evidence", headers: ana, payload: { ingredientsText, verifiedVeganClaim: true } });
    await repo.saveProduct({
      gtin: "4006381333931", verdict: "non_vegetarian", assurance: "label_based", definitive: true, reason: "gelatine",
      matchedIngredients: ["gelatine"], findings: [], classifierVersion: "x", traces: [], revision: 1, evidence: [],
    });
    expect((await send("water, sugar")).json()).toMatchObject({ verdict: "non_vegetarian", revision: 2 });
    await app.close();
  });

  it("parses hostile HTML in linear time and stops oversized downloads", async () => {
    const started = Date.now();
    for (const hostile of ["<script>", "<a href=\"", "<title", "<", "<meta ", '"\\']) {
      extractVisibleText(hostile.repeat(50_000));
      extractVisibleText(`<script>menu ${'\\"'.repeat(50_000)}</script>`);
    }
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(htmlElements("<P>a</p><p>b</P><p>open", ["p"]).map((p) => p.content)).toEqual(["a", "b"]);
    await expect(readAtMost(new Response("x".repeat(20)), 10)).rejects.toThrow("too large");
  });
});
