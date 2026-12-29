import { expect, it } from "vitest";
import { CURATED_MENUS, findCuratedMenu } from "./curated-menus.js";
import { FEATURED_RESTAURANTS } from "./featured-restaurants.js";

it("finds the menu of a curated place only by its id, with or without prefix", () => {
  const withMenu = FEATURED_RESTAURANTS.filter(({ id }) => findCuratedMenu(id));
  expect(withMenu.length).toBeGreaterThanOrEqual(15);
  for (const { id, name } of withMenu) {
    const cleanId = id.replace(/^featured-/, "");
    expect(findCuratedMenu(id)?.restaurantName).toBe(name);
    expect(findCuratedMenu(cleanId)).toBe(findCuratedMenu(id));
    expect(findCuratedMenu(`featured-${cleanId}`)).toBe(findCuratedMenu(id));
  }
  expect(findCuratedMenu("osm-N-1")).toBeUndefined();
  expect(findCuratedMenu("")).toBeUndefined();
});

it("does not give a curated menu a date on which it was read, because nobody read it then", () => {
  for (const menu of Object.values(CURATED_MENUS)) expect(menu.sourceCapturedAt).toBe("");
});
