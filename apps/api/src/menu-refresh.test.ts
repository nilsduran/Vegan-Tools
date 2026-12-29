import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import type { TokenVerifier } from "./auth.js";
import { CommunityEdits, dishKey, MemoryCommunityEditStore } from "./community-edits.js";
import type { MenuAnalyzer } from "./menu-analyzer.js";
import type { MenuDiscoverer } from "./menu-discovery.js";
import { fingerprint } from "./menu-refresh.js";
import { MemoryMenuSourceStore } from "./menu-source-store.js";
import { MemoryRestaurantMenuCache } from "./restaurant-menu-cache.js";
import { MemoryRepository } from "./store.js";

const bar: RestaurantCandidate = {
  id: "node-1", name: "Bar Manolo", address: "Carrer Inventat, 1, Barcelona", latitude: 41.4, longitude: 2.1,
  mapUrl: "https://openstreetmap.org", provider: "openstreetmap",
};
const sourceUrl = "https://barmanolo.example/carta";
const verifyToken: TokenVerifier = async (token) => (token === "ana" ? { id: token, name: token, username: token } : undefined);

const dishes = (names: string[]) => [{ id: "s", name: "Plats", items: names.map((name, index) => ({
  id: `d${index}`, originalName: name, name, description: "", price: "", verdict: "unknown" as const, reason: "", modifications: [],
})) }];

/** A saved menu of the bar, read by the app from its website, which now says `website`. */
async function setUp({ website = "old page", read = ["Hummus", "Falàfel"], saved = {} }: { website?: string; read?: string[]; saved?: Partial<MenuDraft> } = {}) {
  const cache = new MemoryRestaurantMenuCache();
  const sources = new MemoryMenuSourceStore();
  const editStore = new MemoryCommunityEditStore();
  let analyses = 0;
  const upload = (text: string) => ({ filename: "restaurant-menu.txt", mimetype: "text/plain", buffer: Buffer.from(text) });
  const discoverer: MenuDiscoverer = { discover: async () => ({ upload: upload(website), sourceUrl }) };
  const analyzer: MenuAnalyzer = { analyze: async (draft) => {
    analyses += 1;
    return { ...draft, status: "ready", sections: dishes(read) };
  } } as MenuAnalyzer;
  const app = await buildApp({ repo: new MemoryRepository(), verifyToken, communityEdits: new CommunityEdits(editStore), restaurantMenuCache: cache, menuSourceStore: sources, menuAnalyzer: analyzer, menuDiscoverer: discoverer });
  const menu: MenuDraft = {
    id: "saved", editToken: "cached", status: "ready", restaurantName: bar.name, sourceLabel: "Restaurant website", sourceUrl,
    sourceFiles: await sources.save("saved", [upload("old page")]), sourceCapturedAt: "2026-12-01T00:00:00Z", originalLanguage: "ca",
    createdAt: "2026-12-01T00:00:00Z", originalDeleteAt: "2027-01-01T00:00:00Z", sections: dishes(["Hummus"]),
    communityNotes: "Ask for no yoghurt", ...saved,
  };
  await cache.save(bar, menu);
  const refresh = () => app.inject({ method: "POST", url: `/v1/restaurants/${bar.id}/menu/refresh`, headers: { authorization: "Bearer ana" } });
  /** The reading goes on after the answer: follow it to the end. */
  const finished = async (draft: MenuDraft) => {
    for (;;) {
      const next = (await app.inject({ url: `/v1/menus/analyses/${draft.id}?token=${draft.editToken}` })).json() as MenuDraft;
      if (next.status !== "processing") return next;
    }
  };
  const names = async () => (await cache.get(bar))!.menu.sections[0]!.items.map((item) => item.name);
  return { cache, editStore, refresh, finished, names, analyses: () => analyses };
}

describe("reading a saved menu again", () => {
  it("pays for nothing when the website has not changed, and only dates the check", async () => {
    const { cache, refresh, analyses } = await setUp();
    expect((await refresh()).json()).toEqual({ outcome: "unchanged" });
    expect(analyses()).toBe(0);
    const { menu } = (await cache.get(bar))!;
    expect(menu.sourceCheckedAt).toBeTruthy();
    expect(menu.sourceCapturedAt).toBe("2026-12-01T00:00:00Z");
    expect((await refresh()).json()).toEqual({ outcome: "recent" });
  });

  it("replaces the menu when the website has a new one, and keeps the notes", async () => {
    const { cache, refresh, finished, names } = await setUp({ website: "new page" });
    const response = await refresh();
    expect(response.statusCode).toBe(202);
    await finished(response.json().draft);
    expect(await names()).toEqual(["Hummus", "Falàfel"]);
    expect((await cache.get(bar))!.menu.communityNotes).toBe("Ask for no yoghurt");
  });

  it.each<[string, Partial<MenuDraft>]>([
    ["reviewed by hand, which has no saved original", { sourceFiles: [] }],
    ["that a person uploaded", { sourceLabel: "Restaurant website and saved menu" }],
  ])("does not replace a menu %s", async (_, saved) => {
    const { refresh, finished, names } = await setUp({ website: "new page", saved });
    expect((await finished((await refresh()).json().draft)).status).toBe("ready");
    expect(await names()).toEqual(["Hummus"]);
  });

  it("does not replace a menu that loses a dish people corrected", async () => {
    const { editStore, refresh, finished, names } = await setUp({ website: "new page", read: ["Falàfel", "Olives"] });
    await editStore.add({ place: bar, dish: dishKey("Hummus"), userId: "ana", changes: { dish: { verdict: "vegan", reason: "", modifications: [] } } });
    await finished((await refresh()).json().draft);
    expect(await names()).toEqual(["Hummus"]);
  });

  it("does not replace a menu where a dish that people called vegan is described differently", async () => {
    const changed = dishes(["Hummus"]);
    changed[0]!.items[0]!.description = "With feta";
    const { editStore, refresh, finished, cache } = await setUp({ website: "new page", read: ["Hummus"], saved: { sections: changed } });
    await editStore.add({ place: bar, dish: dishKey("Hummus"), userId: "ana", changes: { dish: { verdict: "vegan", reason: "", modifications: [] } } });
    await finished((await refresh()).json().draft);
    expect((await cache.get(bar))!.menu.id).toBe("saved");
  });

  it("knows that the website is the same when the original is no longer kept", async () => {
    const { refresh, analyses } = await setUp({ saved: { sourceFiles: [], sourceHash: fingerprint([{ buffer: Buffer.from("old page") }]) } });
    expect((await refresh()).json()).toEqual({ outcome: "unchanged" });
    expect(analyses()).toBe(0);
  });

  it("does not replace a long menu with a much shorter reading", async () => {
    const { refresh, finished, names } = await setUp({ website: "new page", read: ["Olives"], saved: { sections: dishes(["Hummus", "Falàfel", "Tahina"]) } });
    await finished((await refresh()).json().draft);
    expect(await names()).toEqual(["Hummus", "Falàfel", "Tahina"]);
  });
});
