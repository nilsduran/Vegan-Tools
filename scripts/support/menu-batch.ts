/**
 * @file menu-batch.ts
 * @description The menus read by scripts/read-menus.ts: one file each until somebody has looked at
 * them, and a page to review their vegan dishes.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { MenuDraft, RestaurantCandidate } from "@vegan-tools/domain";
import { isSpecialMenu } from "../../apps/api/src/menu-discovery.js";
import { MemoryRestaurantMenuCache, type CachedRestaurantMenu, type SavedRestaurant } from "../../apps/api/src/restaurant-menu-cache.js";

/** `looked` when its dishes have had the second look (second-look.ts). */
export type BatchMenu = Pick<CachedRestaurantMenu, "restaurant" | "menu"> & { looked?: boolean };

const address = (menu: MenuDraft) => new URL(menu.sourceUrl ?? "https://unknown.invalid");
/** The menu of Christmas, of New Year's Eve or for groups: not what is served any other day. */
const isOnlySpecial = (menu: MenuDraft) => isSpecialMenu(address(menu), "");
/** The same inside a longer menu: those dishes are gone in a few weeks. */
const FESTIVE = /nadal|navid|christmas|xmas|festive|sant esteve|cap d.any|nochevieja|nochebuena|new year|\breis\b|\breyes\b|sant valent|san valent|valentine/i;
const withoutFestive = (menu: MenuDraft): MenuDraft => ({ ...menu, sections: menu.sections.filter(({ name, nameCa }) => !FESTIVE.test(`${name} ${nameCa ?? ""}`)) });
/** Menus for groups can be all there is: a person decides. */
const GROUPS = /\bgrups?\b|\bgrupos?\b|\bgroups?\b/i;
const specialSections = (menu: MenuDraft) => menu.sections.map(({ name, nameCa }) => nameCa || name).filter((name) => GROUPS.test(name));

export function readBatch(folder: string): Array<BatchMenu & { file: string }> {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((name) => name.endsWith(".json")).sort()
    .map((name) => ({ file: join(folder, name), ...(JSON.parse(readFileSync(join(folder, name), "utf8")) as BatchMenu) }));
}

/** Leaves in a folder what the API would share with everyone. Menus that are already public are not read again. */
export class BatchMenuCache extends MemoryRestaurantMenuCache {
  constructor(private readonly folder: string, private readonly findPublic: (id: string) => Promise<MenuDraft | undefined>) {
    super();
    mkdirSync(folder, { recursive: true });
    for (const { restaurant, menu } of readBatch(folder)) void super.save(restaurant, menu);
  }

  override async get(restaurant: RestaurantCandidate) {
    const here = await super.get(restaurant);
    if (here) return here;
    const menu = await this.findPublic(restaurant.id);
    return menu && { restaurant, menu, savedAt: new Date().toISOString() };
  }

  override async save(restaurant: SavedRestaurant, menu: MenuDraft) {
    const usual = withoutFestive(menu);
    if (isOnlySpecial(menu) || (usual.sections.length === 0 && menu.sections.length > 0)) {
      console.log(`  Fora: ${restaurant.name} només ensenya un menú especial (${menu.sourceUrl})`);
      return;
    }
    // The original stays on the restaurant's website: the copy kept by this process ends with it.
    const saved = { ...usual, sourceFiles: [] };
    await super.save(restaurant, saved);
    writeFileSync(join(this.folder, `${restaurant.id.replace(/[^\w-]/g, "_")}.json`), JSON.stringify({ restaurant, menu: saved }, null, 1));
  }
}

const cell = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").replaceAll("|", "/").trim();

/** Every dish, by sections, as it would be shown. The name in brackets is the one printed on the menu. */
export function reviewPage(menus: BatchMenu[]): string {
  const parts = menus.map(({ restaurant, menu }) => {
    const dishes = menu.sections.flatMap((section) => section.items);
    const vegan = dishes.filter((dish) => dish.verdict === "vegan" || dish.verdict === "probably_vegan");
    const special = specialSections(menu);
    const label = { vegan: "**Vegà**", probably_vegan: "Probablement vegà", vegetarian: "Vegetarià", probably_vegetarian: "Probablement vegetarià", non_vegetarian: "No vegà", unknown: "Desconegut" };
    const diet = restaurant.isVegan ? "local 100 % vegà" : restaurant.isVegetarian ? "local vegetarià" : "local amb carn o peix";
    return [
      `## ${restaurant.name}`,
      `${diet} · ${dishes.length} plats, ${vegan.length} com a vegans · [carta original](${menu.sourceUrl})`,
      ...(special.length > 0 ? [`**Compte, pot ser un menú especial:** ${special.map(cell).join(", ")}`] : []),
      ...menu.sections.map((section) => [
        `### ${section.nameCa || section.name}`,
        ...(section.note ? [`*${section.noteCa || section.note}*`] : []),
        "| Plat | Descripció | Resultat | Motiu | Adaptable |\n| --- | --- | --- | --- | --- |\n" +
          section.items.map((dish) => `| ${cell(dish.nameCa || dish.name)}${dish.nameCa === dish.originalName ? "" : ` (${cell(dish.originalName)})`} | ${cell(dish.descriptionCa || dish.description)} | ${label[dish.verdict]} | ${cell(dish.reasonCa || dish.reason)} | ${cell(dish.modificationNoteCa || dish.modificationNote)} |`).join("\n"),
      ].join("\n\n")),
    ].join("\n\n");
  });
  return `# Cartes per revisar\n\n${menus.length} cartes llegides i encara no publicades. Per descartar-ne una, esborra'n el fitxer.\n\n${parts.join("\n\n")}\n`;
}
