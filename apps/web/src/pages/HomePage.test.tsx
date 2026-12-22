// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HomePage, extractNeighborhood } from "./HomePage";
import { setLanguage } from "../i18n";
import * as api from "../api";

describe("HomePage Spotlight Cards", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders quick cards in English with no obsolete badges or buttons", () => {
    setLanguage("en");
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    // Recipes are switched off (features.ts): no recipe card on the home page
    expect(screen.queryByRole("heading", { name: /Recipes/i })).toBeNull();

    // Resources card in English
    expect(screen.getByRole("heading", { name: /Understand veganism/i })).toBeDefined();
    expect(screen.getByText(/History from ancient origins to modern thinkers/i)).toBeDefined();

    // Obsolete tags must NOT exist
    expect(screen.queryByText(/RECURSOS & APRENENTATGE/i)).toBeNull();
    expect(screen.queryByText(/Explora recursos/i)).toBeNull();
  });

  it("renders quick cards in Catalan when language is ca", () => {
    setLanguage("ca");
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("heading", { name: /Receptes/i })).toBeNull();
    expect(screen.getByRole("heading", { name: /Comprendre el veganisme/i })).toBeDefined();
    expect(screen.getByText(/Història des dels orígens antics fins a pensadores modernes/i)).toBeDefined();

    expect(screen.queryByText(/RECURSOS & APRENENTATGE/i)).toBeNull();
    expect(screen.queryByText(/Explora recursos/i)).toBeNull();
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
    vi.spyOn(api, "getRecentRestaurantMenus").mockResolvedValue([]);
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
    expect(await screen.findByRole("button", { name: "Change city: Marseille" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Featured in Barcelona" })).toBeDefined();
  });

  it("remembers the chosen city, and forgets it when asked to use the location", async () => {
    vi.spyOn(api, "getApproximateLocation").mockResolvedValue({ latitude: 41.39, longitude: 2.17, city: "Barcelona" });
    renderHome();
    fireEvent.click(await screen.findByRole("button", { name: "Change city: Barcelona" }));
    fireEvent.click(screen.getByRole("button", { name: /^Berlin/ }));
    expect(screen.getByRole("button", { name: "Change city: Berlin" })).toBeDefined();

    cleanup();
    renderHome();
    fireEvent.click(screen.getByRole("button", { name: "Change city: Berlin" }));
    expect(screen.getByRole("link", { name: /See all on map/ }).getAttribute("href")).toMatch(/near=52/);
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(await screen.findByRole("button", { name: "Change city: Barcelona" })).toBeDefined();
    expect(localStorage.getItem("vegan-tools-city")).toBeNull();
  });
});
