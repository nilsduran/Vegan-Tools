// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { VeganBadgeIcon, VegetarianBadgeIcon, VegFriendlyBadgeIcon } from "./DietIcons";

describe("DietIcons", () => {
  it("draws a different shape for each diet, in the colour of the text", () => {
    const drawings = [VeganBadgeIcon, VegetarianBadgeIcon, VegFriendlyBadgeIcon].map((Icon) => {
      const svg = render(<Icon size={18} />).container.querySelector("svg")!;
      expect(svg.getAttribute("stroke")).toBe("currentColor");
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      return svg.innerHTML;
    });
    expect(new Set(drawings).size).toBe(3);
  });
});
