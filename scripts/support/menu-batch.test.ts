import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BatchMenuCache, readBatch, reviewPage } from "./menu-batch.js";

const folder = mkdtempSync(join(tmpdir(), "menu-batch-"));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const restaurant = { id: "node-1", name: "Prova", address: "", latitude: 41, longitude: 2, mapUrl: "", provider: "openstreetmap" } as never;
const dish = (originalName: string, verdict: string) => ({ id: originalName, originalName, name: originalName, verdict, reason: "" });
const menu = { id: "m", status: "ready", sourceUrl: "https://prova.example/carta", sourceFiles: [{ url: "x" }], sections: [{ items: [dish("Hummus", "vegan"), dish("Truita", "vegetarian")] }] } as never;

describe("a batch of menus waiting for review", () => {
  it("keeps what was read, and does not read it again next time", async () => {
    await new BatchMenuCache(folder, async () => undefined).save(restaurant, menu);
    const findPublic = vi.fn(async () => undefined);
    expect((await new BatchMenuCache(folder, findPublic).get(restaurant))?.menu.sourceFiles).toEqual([]);
    expect(findPublic).not.toHaveBeenCalled();
    expect(readBatch(folder)).toHaveLength(1);
  });

  it("uses the menu that is already public", async () => {
    expect((await new BatchMenuCache(folder, async () => menu).get(restaurant))?.menu).toBe(menu);
    expect(readBatch(folder)).toHaveLength(0);
  });

  it("leaves out the menu of Christmas, alone or inside another, and warns of the one for groups", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await new BatchMenuCache(folder, async () => undefined).save(restaurant, { ...(menu as object), sourceUrl: "https://prova.example/menu-nadal.pdf" } as never);
    expect(readBatch(folder)).toHaveLength(0);
    const festive = { name: "Christmas menu", nameCa: "Menú de Nadal", items: [dish("Rostit", "non_vegetarian")] };
    await new BatchMenuCache(folder, async () => undefined).save(restaurant, { ...(menu as object), sections: [festive] } as never);
    expect(readBatch(folder)).toHaveLength(0);
    await new BatchMenuCache(folder, async () => undefined).save(restaurant, { ...(menu as object), sections: [festive, { name: "Usual", items: [dish("Hummus", "vegan")] }] } as never);
    expect(readBatch(folder)[0]!.menu.sections.map(({ name }) => name)).toEqual(["Usual"]);
    expect(reviewPage([{ restaurant, menu: { ...(menu as object), sections: [{ name: "Groups", nameCa: "Menús de grup", items: [] }] } as never }])).toContain("pot ser un menú especial");
  });

  it("shows for review only the dishes called vegan", () => {
    const page = reviewPage([{ restaurant, menu }]);
    expect(page).toContain("Hummus");
    expect(page).not.toContain("Truita");
  });
});
