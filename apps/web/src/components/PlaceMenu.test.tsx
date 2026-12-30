// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { MenuDraft, MenuItem } from "@vegan-tools/domain";
import { PlaceMenu, pickDishes } from "./PlaceMenu";

const dish = (name: string, verdict: MenuItem["verdict"], description = "") =>
  ({ id: name, name, originalName: name, description, price: "", verdict, reason: "", modifications: [] }) as MenuItem;
const menuOf = (...sections: MenuItem[][]) =>
  ({ sections: sections.map((items, index) => ({ id: `s${index}`, name: `Section ${index}`, items })) }) as unknown as MenuDraft;
const show = (menu: MenuDraft | null | undefined) =>
  render(<PlaceMenu restaurantId="a" menu={menu} />, { wrapper: MemoryRouter });

describe("PlaceMenu", () => {
  afterEach(cleanup);

  it("only offers dishes known to be vegan, and says how many there are", () => {
    show(menuOf([dish("Hummus", "vegan"), dish("Beef burger", "non_vegetarian")], [dish("Risotto", "probably_vegan"), dish("Omelette", "vegetarian")]));
    expect(screen.getByText("Hummus")).toBeDefined();
    expect(screen.queryByText("Risotto")).toBeNull();
    expect(screen.queryByText("Omelette")).toBeNull();
    expect(screen.getByText("1 vegan dish out of 4")).toBeDefined();
  });

  it("takes dishes from every section, those with a description first", () => {
    const menu = menuOf([dish("A1", "vegan", "Bread and tomato"), dish("A2", "vegan", "Olives and oil")], [dish("B1", "vegan"), dish("B2", "vegan", "Rice with peas")]);
    expect(pickDishes(menu).map((item) => item.name)).toEqual(["A1", "A2", "B2", "B1"]);
  });

  it("neither shows nor counts twice a dish that is in two menus", () => {
    show(menuOf([dish("Hummus", "vegan")], [dish("hummus ", "vegan"), dish("Omelette", "vegetarian")]));
    expect(screen.getAllByText(/hummus/i)).toHaveLength(1);
    expect(screen.getByText("1 vegan dish out of 2")).toBeDefined();
  });

  it("says when the menu was read", () => {
    show({ ...menuOf([dish("Hummus", "vegan")]), sourceCapturedAt: "2026-03-01T12:00:00Z" } as MenuDraft);
    expect(screen.getByText(/Menu read on 1 March 2026/)).toBeTruthy();
  });

  it("offers to find the menu when nobody has read it", () => {
    show(null);
    expect(screen.getByText("Its menu has not been read yet.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Find menu" }).getAttribute("href")).toBe("/restaurant/a/menu");
  });

  it("does not say that there is no vegan dish while the menu loads", () => {
    show(undefined);
    expect(screen.queryByText(/vegan/)).toBeNull();
    expect(screen.queryByText(/read yet/)).toBeNull();
  });
});
