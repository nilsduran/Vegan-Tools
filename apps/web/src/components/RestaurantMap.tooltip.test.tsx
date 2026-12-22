// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { tooltipText } from "./RestaurantMap";

describe("map pin tooltip", () => {
  it("shows a restaurant name as text, never as markup", () => {
    const name = '<img src=x onerror="alert(1)">';
    const label = tooltipText(name);
    expect(label.textContent).toBe(name);
    expect(label.querySelector("img")).toBeNull();
  });
});
