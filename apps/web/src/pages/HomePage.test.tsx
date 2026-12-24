// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HomePage, extractNeighborhood, homeSearchTarget } from "./HomePage";
import { setLanguage } from "../i18n";
import * as api from "../api";

describe("HomePage", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows the three things the app does, in English", () => {
    setLanguage("en");
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    // Recipes are switched off (features.ts): no recipe card on the home page
    expect(screen.queryByRole("heading", { name: /Recipes/i })).toBeNull();

    expect(screen.getByRole("link", { name: "Scan a product" }).getAttribute("href")).toBe("/scanner");
    expect(screen.getByRole("link", { name: "Read a menu" }).getAttribute("href")).toBe("/map?upload=1");
    expect(screen.getByRole("link", { name: "Find restaurants" }).getAttribute("href")).toMatch(/^\/map/);
    expect(screen.getByRole("heading", { name: /Understand veganism/i })).toBeDefined();

  });

  it("shows them in Catalan", () => {
    setLanguage("ca");
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("heading", { name: /Receptes/i })).toBeNull();
    expect(screen.getByRole("link", { name: "Escanejar producte" })).toBeDefined();
    expect(screen.getByRole("heading", { name: /Comprendre el veganisme/i })).toBeDefined();
  });
});

describe("homeSearchTarget", () => {
  it("opens the product of a barcode, also when it is typed in groups", () => {
    expect(homeSearchTarget("3 017620 422003")).toBe("/product/3017620422003");
  });

  it("looks for anything else on the map", () => {
    expect(homeSearchTarget(" Cal Xic & fills ")).toBe("/map?q=Cal%20Xic%20%26%20fills");
    expect(homeSearchTarget("1984")).toBe("/map?q=1984");
  });
});

describe("extractNeighborhood", () => {
  it("names the town, not the street, when the town comes with its postcode", () => {
    expect(extractNeighborhood("Carrer Major, 3, 08511 Tavertet")).toBe("Tavertet");
  });

  it("keeps the neighbourhood of a Barcelona address", () => {
    expect(extractNeighborhood("Carrer de València, 204, Eixample, 08011 Barcelona")).toBe("Eixample");
  });
});

describe("HomePage city", () => {
  beforeEach(() => {
    localStorage.clear();
    setLanguage("en");
    vi.spyOn(api, "getCuratedRestaurants").mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const renderHome = () => render(<MemoryRouter><HomePage /></MemoryRouter>);

  it("does not call a distant place by the name of the closest featured city", async () => {
    vi.spyOn(api, "getApproximateLocation").mockResolvedValue({ latitude: 43.2965, longitude: 5.3698, city: "Marseille" });
    renderHome();
    expect(await screen.findByText("None in Marseille yet.")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Featured in Barcelona" })).toBeDefined();
  });

  it("says near, not in, when the places are outside the city", async () => {
    vi.spyOn(api, "getApproximateLocation").mockResolvedValue({ latitude: 41.39, longitude: 2.17, city: "Barcelona" });
    localStorage.setItem("vegan-tools-city", JSON.stringify({ name: "Olot", latitude: 42.18, longitude: 2.49 }));
    vi.spyOn(api, "getCuratedRestaurants").mockResolvedValue([
      { id: "x", name: "Lluny", address: "Girona", latitude: 41.98, longitude: 2.82, isFeatured: true } as never,
    ]);
    setLanguage("ca");
    renderHome();
    expect(await screen.findByRole("heading", { name: /^Destacats a prop d'\s?Olot$/ })).toBeDefined();
  });

  it("remembers the chosen city, and forgets it when asked to use the location", async () => {
    vi.spyOn(api, "getApproximateLocation").mockResolvedValue({ latitude: 41.39, longitude: 2.17, city: "Barcelona" });
    renderHome();
    fireEvent.click(await screen.findByRole("button", { name: "Barcelona" }));
    fireEvent.click(screen.getByRole("button", { name: /^Berlin/ }));
    expect(screen.getByRole("button", { name: "Berlin" })).toBeDefined();

    cleanup();
    renderHome();
    fireEvent.click(screen.getByRole("button", { name: "Berlin" }));
    expect(screen.getByRole("link", { name: /See all on map/ }).getAttribute("href")).toMatch(/near=52/);
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(await screen.findByRole("button", { name: "Barcelona" })).toBeDefined();
    expect(localStorage.getItem("vegan-tools-city")).toBeNull();
  });
});
