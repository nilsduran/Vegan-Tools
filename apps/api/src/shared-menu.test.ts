import type { DietVerdict, MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { describe, expect, it } from "vitest";
import { CommunityEdits, dishKey, EditSnapshot, MemoryCommunityEditStore } from "./community-edits.js";
import { CURATED_RESTAURANTS } from "./curated-restaurants.js";
import { asShared } from "./shared-menu.js";

const bar: RestaurantCandidate = {
  id: "node-1", name: "Bar Manolo", address: "Carrer Inventat, 1, Barcelona", latitude: 41.4, longitude: 2.1,
  provider: "openstreetmap", mapUrl: "https://www.openstreetmap.org/node/1",
};
const madmad = CURATED_RESTAURANTS.find((venue) => venue.websiteUrl?.includes("madmadvegan"))!;

/** A menu saved before today's rules: whatever its dishes name, it says that they are vegan. */
const saved = (dishes: Record<string, DietVerdict>, sourceUrl?: string): MenuDraft => ({
  id: "m", editToken: "cached", status: "ready", restaurantName: "", sourceLabel: "Restaurant website", sourceUrl, sourceFiles: [],
  sourceCapturedAt: "2026-12-23T00:00:00Z", originalLanguage: "ca", createdAt: "2026-12-23T00:00:00Z", originalDeleteAt: "2026-12-23T00:00:00Z",
  sections: [{ id: "s", name: "Plats", items: Object.entries(dishes).map(([name, verdict]) => ({
    id: name, originalName: name, name, description: "", price: "", verdict, reason: "", modifications: [],
  })) }],
});

async function shown(restaurant: RestaurantCandidate, menu: MenuDraft, prepare?: (edits: CommunityEdits) => Promise<unknown>) {
  const edits = new CommunityEdits(new MemoryCommunityEditStore(), 0);
  await prepare?.(edits);
  const entry = asShared({ restaurant, menu, savedAt: "2099-01-01T00:00:00Z" }, await edits.current());
  return Object.fromEntries(entry!.menu.sections[0]!.items.map((item) => [item.name, item.verdict]));
}

describe("a saved menu goes through today's rules", () => {
  it("lowers the dishes that name an animal ingredient, and raises none", async () => {
    const menu = saved({ "Crema amb pernil": "vegan", "Amanida amb formatge": "probably_vegan", Hummus: "vegan", "Arròs blanc": "unknown" });
    expect(await shown(bar, menu)).toEqual({
      "Crema amb pernil": "non_vegetarian", "Amanida amb formatge": "vegetarian", Hummus: "vegan", "Arròs blanc": "unknown",
    });
    expect(menu.sections[0]!.items[0]!.verdict).toBe("vegan");
  });

  it("believes a 100% vegan venue, and no other place that has its website", async () => {
    const dishes = { "Calamares rebozados": "vegan" } as const;
    expect(await shown(madmad, saved(dishes))).toEqual(dishes);
    // The search for a website may have found the wrong one.
    expect(await shown(bar, saved(dishes, `${madmad.websiteUrl}/carta`))).toEqual({ "Calamares rebozados": "non_vegetarian" });
    // What the record says about itself is not enough: anyone may have sent it.
    expect(await shown({ ...bar, isVegan: true, websiteUrl: madmad.websiteUrl }, saved(dishes))).toEqual({ "Calamares rebozados": "non_vegetarian" });
  });

  it("applies the rules to a curated venue once someone says that it is not vegan", async () => {
    const lower = (edits: CommunityEdits) => edits.add({ place: madmad, userId: "ana", changes: { diet: "vegetarian" } });
    expect(await shown(madmad, saved({ "Amanida amb formatge": "vegan" }), lower)).toEqual({ "Amanida amb formatge": "vegetarian" });
  });

  it("takes nothing for granted when people's corrections cannot be read", () => {
    const entry = asShared({ restaurant: madmad, menu: saved({ "Amanida amb formatge": "vegan" }), savedAt: "2026-12-24T00:00:00Z" }, new EditSnapshot([], false));
    expect(entry!.menu.sections[0]!.items[0]!.verdict).toBe("vegetarian");
  });

  it("leaves the last word to people's corrections", async () => {
    const name = "Calamars de la casa";
    const correct = (edits: CommunityEdits) => edits.add({
      place: bar, userId: "ana", dish: dishKey(name),
      changes: { dish: { verdict: "vegan", reason: "Fets amb konjac.", reasonCa: "Fets amb konjac.", modifications: [], section: "plats" } },
    });
    expect(await shown(bar, saved({ [name]: "vegan" }))).toEqual({ [name]: "non_vegetarian" });
    expect(await shown(bar, saved({ [name]: "vegan" }), correct)).toEqual({ [name]: "vegan" });
  });
});

describe("a dish that usually has dairy, egg or stock, or that says too little", () => {
  const dishes = { Brownie: "vegan", "Croquetes de bolets": "vegan", Paella: "vegan", Hummus: "vegan" } as const;

  it("is in doubt in any place", async () => {
    expect(await shown(bar, saved(dishes))).toEqual({ Brownie: "probably_vegan", "Croquetes de bolets": "probably_vegan", Paella: "unknown", Hummus: "vegan" });
  });

  it("is vegan in a 100% vegan place, also when only the map says that it is one", async () => {
    expect(await shown(madmad, saved(dishes))).toEqual(dishes);
    expect(await shown({ ...bar, listedAsVegan: true } as RestaurantCandidate, saved(dishes))).toEqual(dishes);
  });
});

describe("a place listed as 100% vegan that is not curated", () => {
  const dishes = { Calamars: "non_vegetarian", "Pasta amb formatge": "vegetarian", "Croquetes de pernil": "vegan", Hummus: "vegan", "Plat del dia": "unknown" } as const;
  const unsure = { Calamars: "unknown", "Pasta amb formatge": "unknown", "Croquetes de pernil": "unknown", Hummus: "vegan", "Plat del dia": "unknown" };
  const asRead = { ...dishes, "Croquetes de pernil": "non_vegetarian" };
  const listed = { ...bar, listedAsVegan: true };

  it("is not sure about the dishes that sound like meat or cheese, and calls none vegan for it", async () => {
    expect(await shown(listed, saved(dishes))).toEqual(unsure);
    const entry = asShared({ restaurant: listed, menu: saved(dishes), savedAt: "2099-01-01T00:00:00Z" }, new EditSnapshot([], true));
    expect(entry!.menu.sections[0]!.items[0]!.reasonCa).toMatch(/pregunta-ho/);
  });

  it("believes what the server knows of the place, and not the record that a browser may have sent", async () => {
    const entry = { restaurant: { ...bar, isVegan: true, tags: ["vegan"] }, menu: saved(dishes), savedAt: "2099-01-01T00:00:00Z" };
    const verdict = (known?: RestaurantCandidate) => asShared(entry, new EditSnapshot([], true), known)!.menu.sections[0]!.items[0]!.verdict;
    expect(verdict()).toBe("non_vegetarian");
    expect(verdict({ ...bar, isVegan: true })).toBe("unknown");
  });

  it("follows what people say about the place, and about a dish", async () => {
    const say = (diet: "vegan" | "vegetarian") => (edits: CommunityEdits) => edits.add({ place: bar, userId: "ana", changes: { diet } });
    expect(await shown(listed, saved(dishes), say("vegetarian"))).toEqual(asRead);
    expect(await shown(bar, saved(dishes), say("vegan"))).toEqual(unsure);
    const correct = (edits: CommunityEdits) => edits.add({
      place: bar, userId: "ana", dish: dishKey("Calamars"),
      changes: { dish: { verdict: "non_vegetarian", reason: "Squid.", reasonCa: "Calamar.", modifications: [], section: "plats" } },
    });
    expect(await shown(listed, saved(dishes), correct)).toEqual({ ...unsure, Calamars: "non_vegetarian" });
  });

  it("takes nothing for granted when people's corrections cannot be read", () => {
    const entry = asShared({ restaurant: listed, menu: saved(dishes), savedAt: "2099-01-01T00:00:00Z" }, new EditSnapshot([], false));
    expect(entry!.menu.sections[0]!.items[0]!.verdict).toBe("non_vegetarian");
  });
});
