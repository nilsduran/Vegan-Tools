// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ALL_FILTERS, CATEGORY_FILTERS, CUISINE_FILTERS, FilterPills, filterRestaurants } from "./FilterPills";
import { CUISINE_GROUPS } from "../utils/cuisine";
import type { RestaurantCandidate } from "@vegan-tools/domain";

describe("FilterPills consolidation and matching logic", () => {
  it("does not have standalone 'ramen' or 'fish_and_chips' filter pills", () => {
    const hasRamen = CATEGORY_FILTERS.some((f) => f.id === "ramen");
    const hasFishChips = CATEGORY_FILTERS.some((f) => f.id === "fish_and_chips");
    expect(hasRamen).toBe(false);
    expect(hasFishChips).toBe(false);
  });

  it("has one filter for each cuisine group, with its drawing", () => {
    const ids = CUISINE_FILTERS.map((f) => f.id);
    for (const group of CUISINE_GROUPS) expect(ids).toContain(group.id);
  });

  it("finds bakeries and pastry shops with one filter", () => {
    const bakeryPastry = CUISINE_FILTERS.find((f) => f.id === "bakery");
    expect(bakeryPastry).toBeDefined();
    expect(bakeryPastry?.labelKey).toBe("Bakery");

    // Matches both bakery/forn and pastry/croissant
    const fornPlace: RestaurantCandidate = {
      id: "forn-1",
      name: "Forn Sant Jordi",
      address: "Carrer Major 1",
      latitude: 41.38,
      longitude: 2.16,
      mapUrl: "https://example.com",
      provider: "openstreetmap",
      tags: ["bakery", "forn"],
    };
    const pastryPlace: RestaurantCandidate = {
      id: "pastry-1",
      name: "La Besneta",
      address: "Carrer de Torrijos 37",
      latitude: 41.40,
      longitude: 2.15,
      mapUrl: "https://example.com",
      provider: "openstreetmap",
      tags: ["pastisseria", "croissant"],
    };

    expect(bakeryPastry?.match(fornPlace)).toBe(true);
    expect(bakeryPastry?.match(pastryPlace)).toBe(true);
  });

  it("lists under 'vegan' only the places labelled as 100% vegan", () => {
    const base = { address: "", latitude: 41.4, longitude: 2.1, mapUrl: "https://example.com", provider: "openstreetmap" } as const;
    const places: RestaurantCandidate[] = [
      { ...base, id: "proof", name: "Bar Manolo", isVegan: true },
      { ...base, id: "name", name: "Plant-Based Burgers" },
      { ...base, id: "vegetarian", name: "Restaurante Vegetariano y Vegano", isVegetarian: true },
    ];
    const ids = (filter: string) => filterRestaurants(places, [filter]).map((r) => r.id);
    expect(ids("vegan")).toEqual(["proof"]);
    expect(ids("vegetarian")).toEqual(["vegetarian"]);
    expect(ids("vegan_options")).toEqual(["proof", "name", "vegetarian"]);
  });

  it("matches ramen, noodles, udon, pho, and Asian cuisine with 'asian' filter", () => {
    const asianFilter = ALL_FILTERS.find((f) => f.id === "asian");
    expect(asianFilter).toBeDefined();

    const ramenShop: RestaurantCandidate = {
      id: "ramen-1",
      name: "Vegan Ramen House",
      address: "Carrer d'Aragó 100",
      latitude: 41.39,
      longitude: 2.16,
      mapUrl: "https://example.com",
      provider: "openstreetmap",
      cuisine: "ramen",
      tags: ["japanese", "noodles"],
    };
    const udonShop: RestaurantCandidate = {
      id: "udon-1",
      name: "Tokyo Udon & Soba",
      address: "Carrer de Balmes 50",
      latitude: 41.39,
      longitude: 2.16,
      mapUrl: "https://example.com",
      provider: "openstreetmap",
      tags: ["udon", "soba"],
    };
    const generalAsian: RestaurantCandidate = {
      id: "asian-1",
      name: "Desoriente Asian Tapas",
      address: "Carrer de Ramon Turró 209",
      latitude: 41.40,
      longitude: 2.20,
      mapUrl: "https://example.com",
      provider: "openstreetmap",
      tags: ["asian", "thai", "vietnamese"],
    };

    expect(asianFilter?.match(ramenShop)).toBe(true);
    expect(asianFilter?.match(udonShop)).toBe(true);
    expect(asianFilter?.match(generalAsian)).toBe(true);

    const candidates = [ramenShop, udonShop, generalAsian];
    const filtered = filterRestaurants(candidates, ["asian"]);
    expect(filtered).toHaveLength(3);
  });
});

describe("FilterPills in two levels", () => {
  const base = { address: "", latitude: 41.4, longitude: 2.1, mapUrl: "https://example.com", provider: "openstreetmap" } as const;
  const places: RestaurantCandidate[] = [
    { ...base, id: "pizza", name: "A", cuisine: "pizza" },
    { ...base, id: "pasta", name: "B", cuisine: "pasta" },
    { ...base, id: "sushi", name: "C", cuisine: "sushi" },
    { ...base, id: "thai", name: "D", cuisine: "thai" },
  ];
  const ids = (...filters: string[]) => filterRestaurants(places, filters).map((r) => r.id);

  it("finds the places of any chosen group, each narrowed by its own words", () => {
    expect(ids("italian", "japanese")).toEqual(["pizza", "pasta", "sushi"]);
    expect(ids("italian", "japanese", "italian:Pizza")).toEqual(["pizza", "sushi"]);
  });

  it("offers only the cuisines of the zone, and the words of the chosen groups", () => {
    const toggled: string[] = [];
    render(<FilterPills activeFilters={["italian"]} places={places} onToggleFilter={(id) => toggled.push(id)} onClearFilters={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /filtres|filters/i }));
    expect(screen.queryByRole("button", { name: /kebab/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Pasta" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /^pizz/i }));
    expect(toggled).toEqual(["italian:Pizza"]);
  });
});
