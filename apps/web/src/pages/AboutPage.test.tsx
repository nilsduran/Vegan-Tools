// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { describe, expect, it, afterEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AboutPage } from "./AboutPage";

describe("AboutPage", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders principles and open-source GitHub repository link", () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 1, name: "About Vegan Tools" })).toBeDefined();
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Animals are not things", "A safe space", "No tracking", "When in doubt, we say so",
    ]);

    // The final slash is the one Render finds.
    expect(screen.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy/");
    const githubLink = screen.getByRole("link", { name: "Open source on GitHub" });
    expect(githubLink.getAttribute("href")).toBe("https://github.com/nilsduran/Vegan-Tools");
  });
});
