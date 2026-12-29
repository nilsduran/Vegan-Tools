// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { MenuReaderPage } from "./MenuReaderPage.js";
import * as api from "../api.js";
import { menuDraftSchema, type MenuDraft, type RestaurantCandidate } from "@vegan-tools/domain";

vi.mock("../api.js", () => ({
  searchRestaurants: vi.fn().mockResolvedValue([]),
  resolveRestaurant: vi.fn(),
  discoverRestaurantMenu: vi.fn(),
  discoverMenuByUrl: vi.fn(),
  createRestaurantMenuAnalysis: vi.fn(),
  getMenuDraft: vi.fn(),
  getRestaurantMenu: vi.fn().mockResolvedValue(null),
  getCuratedChanges: vi.fn().mockResolvedValue({ closed: [], restaurants: [] }),
  getRestaurantById: vi.fn().mockResolvedValue(null),
  getApproximateLocation: vi.fn().mockResolvedValue({
    latitude: 41.3879,
    longitude: 2.1699,
    city: "Barcelona",
  }),
}));

function HistoryProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <output data-testid="location-search">{location.search}</output>
      <button type="button" onClick={() => navigate(-1)}>
        Browser back
      </button>
    </div>
  );
}

/** A menu already read from the place and saved on the server. */
const savedMenu: MenuDraft = menuDraftSchema.parse({
  id: "menu-hanai",
  editToken: "cached",
  status: "ready",
  restaurantName: "Hanai Vegana",
  sourceLabel: "Website menu",
  sourceFiles: [],
  sourceCapturedAt: "",
  originalLanguage: "ca",
  sections: [{ id: "sec-1", name: "Pastisseria Artesanal", items: [{
    id: "item-1", name: "Croissant", originalName: "Croissant", description: "", verdict: "vegan", reason: "", modifications: [],
  }] }],
  createdAt: "2026-12-29T00:00:00.000Z",
  originalDeleteAt: "2099-01-01T00:00:00.000Z",
});

function createFakeFile(name: string, type: string, size = 1024): File {
  const blob = new Blob(["%PDF-1.4 fake content"], { type });
  return new File([blob], name, { type });
}

describe("MenuReaderPage Form UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it(
    "allows searching for a restaurant and selecting a candidate",
    async () => {
    const candidate: RestaurantCandidate = {
      id: "foursquare-123",
      name: "Bistro Desconegut",
      address: "Carrer de Jovellanos, 2, Barcelona",
      latitude: 41.385,
      longitude: 2.168,
      websiteUrl: "https://bistrodesconegut.cat",
      mapUrl: "https://foursquare.com/v/123",
      provider: "foursquare",
    };

    vi.mocked(api.searchRestaurants).mockImplementation(async (q) => {
      if (typeof q === "string" && q.includes("Bistro Desconegut")) {
        return [candidate];
      }
      return [];
    });
    vi.mocked(api.resolveRestaurant).mockResolvedValue(candidate);
    vi.mocked(api.discoverRestaurantMenu).mockResolvedValue({
      id: "menu-123",
      editToken: "token-123",
      status: "ready",
      restaurantName: "Bistro Desconegut",
      sourceLabel: "Website menu",
      sourceFiles: [],
      sourceCapturedAt: new Date().toISOString(),
      originalLanguage: "ca",
      sections: [{ id: "sec-1", name: "Primers", items: [] }],
      createdAt: new Date().toISOString(),
      originalDeleteAt: new Date().toISOString(),
    });

    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const searchInput = screen.getByRole("textbox", { name: /search for a restaurant/i });
    expect(searchInput).toBeDefined();

    fireEvent.change(searchInput, { target: { value: "Bistro Desconegut Barcelona" } });
    const searchButton = screen.getByRole("button", { name: /search restaurants/i });
    fireEvent.click(searchButton);

    await waitFor(() => {
      expect(api.searchRestaurants).toHaveBeenCalledWith(
        "Bistro Desconegut Barcelona",
        expect.anything(),
      );
    });

    expect(await screen.findByText("Bistro Desconegut")).toBeDefined();
    expect(screen.getByText(/Carrer de Jovellanos, 2, Barcelona/)).toBeDefined();

    const useButton = screen.getByRole("button", { name: /^(?:menu|carta)$/i });
    fireEvent.click(useButton);

    await waitFor(() => {
      expect(api.resolveRestaurant).toHaveBeenCalledWith(candidate);
      expect(api.discoverRestaurantMenu).toHaveBeenCalledWith(candidate, "https://bistrodesconegut.cat");
    });

    expect(await screen.findByRole("button", { name: /back to map/i })).toBeDefined();
  }, 30000);

  it("opens the saved menu of a curated place without reading it again", async () => {
    const candidate: RestaurantCandidate = {
      id: "featured-hanai-bcn",
      name: "Hanai Vegana",
      address: "Carrer dels Carders, 28, Barcelona",
      latitude: 41.3865,
      longitude: 2.1812,
      mapUrl: "https://maps.google.com",
      provider: "curated",
    };

    vi.mocked(api.searchRestaurants).mockResolvedValue([candidate]);

    vi.mocked(api.getRestaurantMenu).mockResolvedValueOnce(savedMenu);

    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const searchInput = screen.getByRole("textbox", { name: /search for a restaurant/i });
    fireEvent.change(searchInput, { target: { value: "Hanai Vegana" } });
    const searchButton = screen.getByRole("button", { name: /search restaurants/i });
    fireEvent.click(searchButton);

    expect(await screen.findByText("Hanai Vegana")).toBeDefined();

    const useButton = screen.getByRole("button", { name: /^(?:menu|carta)$/i });
    fireEvent.click(useButton);

    // The menu read from the restaurant, saved on the server, opens without reading it again
    expect(await screen.findByRole("heading", { name: "Hanai Vegana" })).toBeDefined();
    expect(await screen.findByRole("heading", { name: /Pastisseria Artesanal/i })).toBeDefined();
    expect(api.discoverRestaurantMenu).not.toHaveBeenCalled();
  });

  it("does not open the menu of a curated place for another one with a similar name", async () => {
    const candidate: RestaurantCandidate = {
      id: "osm-N-78", name: "Vega", address: "Calle Mayor, 1, Madrid", latitude: 40.41, longitude: -3.7,
      mapUrl: "https://www.openstreetmap.org", provider: "openstreetmap",
    };
    vi.mocked(api.searchRestaurants).mockResolvedValue([candidate]);
    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );
    fireEvent.change(screen.getByRole("textbox", { name: /search for a restaurant/i }), { target: { value: "Vega" } });
    fireEvent.click(screen.getByRole("button", { name: /search restaurants/i }));
    expect(await screen.findByText("Vega")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /^(?:menu|carta)$/i }));

    await waitFor(() => expect(api.resolveRestaurant).toHaveBeenCalledWith(candidate));
    expect(screen.queryByRole("heading", { name: /Pastisseria Artesanal/i })).toBeNull();
  });

  it("labels each result with how vegan it is, and the browser's Back button closes an open menu", async () => {
    const vegan: RestaurantCandidate = {
      id: "featured-hanai-bcn",
      name: "Hanai Vegana",
      address: "Carrer dels Carders, 28, Barcelona",
      latitude: 41.3865,
      longitude: 2.1812,
      mapUrl: "https://maps.google.com",
      provider: "curated",
      isVegan: true,
    };
    const options: RestaurantCandidate = {
      id: "osm-N-77",
      name: "Bar Vegan Options",
      address: "Carrer Gran, 1, Barcelona",
      latitude: 41.387,
      longitude: 2.17,
      mapUrl: "https://www.openstreetmap.org",
      provider: "openstreetmap",
      tags: ["restaurant"],
    };
    vi.mocked(api.searchRestaurants).mockResolvedValue([vegan, options]);

    vi.mocked(api.getRestaurantMenu).mockResolvedValueOnce(savedMenu);

    render(
      <MemoryRouter initialEntries={["/", "/map"]} initialIndex={1}>
        <MenuReaderPage />
        <HistoryProbe />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByRole("textbox", { name: /search for a restaurant/i }), { target: { value: "Barcelona" } });
    fireEvent.click(screen.getByRole("button", { name: /search restaurants/i }));

    const veganRow = (await screen.findByText("Hanai Vegana")).closest("li") as HTMLElement;
    const optionsRow = screen.getByText("Bar Vegan Options").closest("li") as HTMLElement;
    expect(veganRow.textContent).toContain("100% Vegan");
    expect(optionsRow.textContent).toContain("Veg-friendly");
    expect(optionsRow.textContent).not.toContain("100% Vegan");

    const menuButtons = screen.getAllByRole("button", { name: /^(?:menu|carta)$/i });
    fireEvent.click(menuButtons[0]!);
    expect(await screen.findByRole("heading", { name: /Pastisseria Artesanal/i })).toBeDefined();
    await waitFor(() => expect(screen.getByTestId("location-search").textContent).toContain("menu=1"));

    fireEvent.click(screen.getByRole("button", { name: "Browser back" }));

    await waitFor(() => expect(screen.queryByRole("heading", { name: /Pastisseria Artesanal/i })).toBeNull());
    expect(screen.getByTestId("location-search").textContent).not.toContain("menu=1");
    // The search is still there, as it was before opening the menu.
    expect(screen.getByText("Bar Vegan Options")).toBeDefined();
  });

  it.each(["featured-tgn-veggiesseria", "tgn-veggiesseria"])(
    "opens a curated place whose id has the featured- prefix from the link ?place=%s",
    async (place) => {
      render(
        <MemoryRouter initialEntries={[`/map?place=${place}`]}>
          <MenuReaderPage />
        </MemoryRouter>
      );

      expect(await screen.findByRole("heading", { name: "La Veggiesseria" })).toBeDefined();
      expect(api.getRestaurantById).not.toHaveBeenCalled();
    },
  );

  it("clears search query and results when clicking the X clear button", async () => {
    const candidate: RestaurantCandidate = {
      id: "foursquare-456",
      name: "NonCurated Unique Restaurant",
      address: "Gran Via, Barcelona",
      latitude: 41.388,
      longitude: 2.165,
      mapUrl: "https://foursquare.com/v/456",
      provider: "foursquare",
    };

    vi.mocked(api.searchRestaurants).mockImplementation(async (q) => {
      if (typeof q === "string" && q.includes("Unique")) {
        return [candidate];
      }
      return [];
    });

    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const searchInput = screen.getByRole("textbox", { name: /search for a restaurant/i });
    fireEvent.change(searchInput, { target: { value: "Unique" } });

    const searchButton = screen.getByRole("button", { name: /search restaurants/i });
    fireEvent.click(searchButton);

    expect(await screen.findByText("NonCurated Unique Restaurant")).toBeDefined();

    // Clear button should be visible
    const clearButton = screen.getByRole("button", { name: /clear|neteja|remove|elimina/i });
    expect(clearButton).toBeDefined();

    fireEvent.click(clearButton);

    // Search query and results should be wiped
    expect((searchInput as HTMLInputElement).value).toBe("");
    expect(screen.queryByText("NonCurated Unique Restaurant")).toBeNull();
    // With nothing left to erase, the cross goes away.
    expect(screen.queryByRole("button", { name: /clear|neteja|remove|elimina/i })).toBeNull();
  });

  it("filters restaurants with AND flags and OR categories", async () => {
    const candidateVeganItalian: RestaurantCandidate = {
      id: "r1",
      name: "Vegan Italian Pasta",
      address: "Carrer de Balmes, 1",
      latitude: 41.38,
      longitude: 2.16,
      mapUrl: "https://example.com/1",
      provider: "curated",
      cuisine: "italian",
      tags: ["vegan", "italian"],
      isVegan: true,
      rating: 4.8,
    };
    const candidateVeganAsian: RestaurantCandidate = {
      id: "r2",
      name: "Vegan Ramen Bar",
      address: "Carrer d'Aragó, 10",
      latitude: 41.39,
      longitude: 2.15,
      mapUrl: "https://example.com/2",
      provider: "curated",
      cuisine: "asian",
      tags: ["vegan", "asian"],
      isVegan: true,
      rating: 4.9,
    };
    const candidateNonVeganItalian: RestaurantCandidate = {
      id: "r3",
      name: "Classic Italian Trattoria",
      address: "Carrer de Mallorca, 50",
      latitude: 41.39,
      longitude: 2.16,
      mapUrl: "https://example.com/3",
      provider: "openstreetmap",
      cuisine: "italian",
      tags: ["italian"],
      isVegan: false,
      rating: 4.2,
    };

    vi.mocked(api.searchRestaurants).mockResolvedValue([
      candidateVeganItalian,
      candidateVeganAsian,
      candidateNonVeganItalian,
    ]);

    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const searchInput = screen.getByRole("textbox", { name: /search for a restaurant/i });
    fireEvent.change(searchInput, { target: { value: "Barcelona" } });
    const searchButton = screen.getByRole("button", { name: /search restaurants/i });
    fireEvent.click(searchButton);

    expect(await screen.findAllByText("Vegan Italian Pasta")).toBeDefined();
    expect(screen.getAllByText("Vegan Ramen Bar").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Classic Italian Trattoria").length).toBeGreaterThan(0);

    // 1. Filter by Vegan
    const veganPill = screen.getByRole("button", { name: /^vegà$|^vegan$/i });
    fireEvent.click(veganPill);

    const resultsList = document.querySelector(".restaurant-results") as HTMLElement;

    // Only the 2 vegan places remain in the results list
    expect(resultsList.textContent).toContain("Vegan Italian Pasta");
    expect(resultsList.textContent).toContain("Vegan Ramen Bar");
    expect(resultsList.textContent).not.toContain("Classic Italian Trattoria");

    // 2. Open Filters dropdown to select Italian (Category: OR)
    const filtersBtn = screen.getByRole("button", { name: /filtres|filters/i });
    fireEvent.click(filtersBtn);

    const pills = within(screen.getByRole("group", { name: "Filter by cuisine or feature" }));
    const italianPill = pills.getByRole("button", { name: /italià|italian/i });
    fireEvent.click(italianPill);

    // Now matches Vegan AND Italian -> only Vegan Italian Pasta
    expect(resultsList.textContent).toContain("Vegan Italian Pasta");
    expect(resultsList.textContent).not.toContain("Vegan Ramen Bar");

    // 3. Also select Asian (Category OR: matches Vegan AND (Italian OR Asian))
    const asianPill = pills.getByRole("button", { name: /asiàtic|asian/i });
    fireEvent.click(asianPill);

    // Both vegan italian and vegan asian match!
    expect(resultsList.textContent).toContain("Vegan Italian Pasta");
    expect(resultsList.textContent).toContain("Vegan Ramen Bar");
    expect(resultsList.textContent).not.toContain("Classic Italian Trattoria");
  });

  it("filters strictly by 4+ leaves rating and hides unrated places", async () => {
    const ratedTop: RestaurantCandidate = {
      id: "r1",
      name: "Top Rated Vegan",
      address: "Carrer de Balmes, 1",
      latitude: 41.38,
      longitude: 2.16,
      mapUrl: "https://example.com/1",
      provider: "curated",
      isVegan: true,
      rating: 4.8,
    };
    const unratedPlace: RestaurantCandidate = {
      id: "r2",
      name: "Unrated New Spot",
      address: "Carrer d'Aragó, 10",
      latitude: 41.39,
      longitude: 2.15,
      mapUrl: "https://example.com/2",
      provider: "openstreetmap",
      isVegan: true,
    };

    vi.mocked(api.searchRestaurants).mockResolvedValue([ratedTop, unratedPlace]);

    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const searchInput = screen.getByRole("textbox", { name: /search for a restaurant/i });
    fireEvent.change(searchInput, { target: { value: "Barcelona" } });
    const searchButton = screen.getByRole("button", { name: /search restaurants/i });
    fireEvent.click(searchButton);

    expect(await screen.findAllByText("Top Rated Vegan")).toBeDefined();
    expect(screen.getAllByText("Unrated New Spot").length).toBeGreaterThan(0);

    // Toggle 4+ leaves filter pill
    const leavesPill = screen.getByRole("button", { name: /4\+ fulles|4\+ leaves/i });
    fireEvent.click(leavesPill);

    const resultsList = document.querySelector(".restaurant-results") as HTMLElement;

    // Only rated place remains; unrated place is filtered out
    expect(resultsList.textContent).toContain("Top Rated Vegan");
    expect(resultsList.textContent).not.toContain("Unrated New Spot");
  });

  it("expands category filters drawer when clicking the Filters funnel button", async () => {
    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const filtersBtn = screen.getByRole("button", { name: /filtres|filters/i });
    expect(filtersBtn).toBeDefined();

    fireEvent.click(filtersBtn);

    // Category filters should now be visible
    expect(screen.getByRole("button", { name: /^restaurant$/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /mediterrani|mediterranean/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /gelats|ice cream/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /sense gluten|gluten-free/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /cuina catalana|catalan cuisine/i })).toBeDefined();
  });

  it("handles PDF menu upload and triggers analysis", async () => {
    const user = userEvent.setup();
    const pdfFile = createFakeFile("lunch-menu.pdf", "application/pdf");

    const mockDraft: MenuDraft = {
      id: "menu-draft-pdf",
      editToken: "token-pdf",
      status: "processing",
      restaurantName: "",
      sourceLabel: "Uploaded menu",
      sourceFiles: [],
      sourceCapturedAt: new Date().toISOString(),
      originalLanguage: "en",
      sections: [],
      createdAt: new Date().toISOString(),
      originalDeleteAt: new Date().toISOString(),
    };

    vi.mocked(api.createRestaurantMenuAnalysis).mockResolvedValueOnce(mockDraft);

    const { container } = render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const fileInput = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    expect(fileInput).toBeDefined();

    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    expect(await screen.findByText("lunch-menu.pdf")).toBeDefined();

    const analyzeButton = screen.getByRole("button", { name: "Read the menu" });
    expect((analyzeButton as HTMLButtonElement).disabled).toBe(false);

    await user.click(analyzeButton);

    await waitFor(() => {
      expect(api.createRestaurantMenuAnalysis).toHaveBeenCalledWith(
        [pdfFile],
        undefined,
      );
    });
  });

  it("gives the menu to the place whose reading failed, not to nobody or to the one selected on the map", async () => {
    const place: RestaurantCandidate = {
      id: "node-8", name: "Bar Mixt", address: "Carrer Nou, 1, Vic", latitude: 41.93, longitude: 2.25,
      websiteUrl: "https://barmixt.example", mapUrl: "https://www.openstreetmap.org/node/8", provider: "openstreetmap",
    };
    const reading: MenuDraft = {
      id: "m8", editToken: "t8", status: "processing", restaurantName: place.name, sourceLabel: "Website menu", sourceFiles: [],
      sourceCapturedAt: new Date().toISOString(), originalLanguage: "ca", sections: [],
      createdAt: new Date().toISOString(), originalDeleteAt: new Date().toISOString(),
    };
    vi.mocked(api.searchRestaurants).mockResolvedValue([place]);
    vi.mocked(api.resolveRestaurant).mockResolvedValue(place);
    vi.mocked(api.discoverRestaurantMenu).mockResolvedValue(reading);
    vi.mocked(api.getMenuDraft).mockResolvedValue({ ...reading, status: "failed", error: "Menu analysis failed" });
    vi.mocked(api.createRestaurantMenuAnalysis).mockResolvedValue(reading);

    const { container } = render(<MemoryRouter initialEntries={["/map?q=Bar%20Mixt"]}><MenuReaderPage /></MemoryRouter>);
    const row = (await screen.findAllByText("Bar Mixt", {}, { timeout: 5_000 })).map((name) => name.closest("li")).find(Boolean)!;
    fireEvent.click([...row.querySelectorAll("button")].find((button) => button.textContent === "Menu")!);

    expect(await screen.findByText("We do not have the menu yet", {}, { timeout: 5_000 })).toBeDefined();
    expect(screen.getByRole("heading", { level: 1, name: "Bar Mixt" })).toBeDefined();
    const page = createFakeFile("carta.png", "image/png");
    fireEvent.change(container.querySelector('input[type="file"][multiple]')!, { target: { files: [page] } });
    fireEvent.click(screen.getByRole("button", { name: "Read the menu" }));
    await waitFor(() => expect(api.createRestaurantMenuAnalysis).toHaveBeenCalledWith([page], place));
  });

  it("handles PNG image menu upload and triggers analysis", async () => {
    const user = userEvent.setup();
    const pngFile = createFakeFile("dinner-menu.png", "image/png");

    const mockDraft: MenuDraft = {
      id: "menu-draft-png",
      editToken: "token-png",
      status: "processing",
      restaurantName: "",
      sourceLabel: "Uploaded menu",
      sourceFiles: [],
      sourceCapturedAt: new Date().toISOString(),
      originalLanguage: "en",
      sections: [],
      createdAt: new Date().toISOString(),
      originalDeleteAt: new Date().toISOString(),
    };

    vi.mocked(api.createRestaurantMenuAnalysis).mockResolvedValueOnce(mockDraft);

    const { container } = render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const fileInput = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    expect(await screen.findByText("dinner-menu.png")).toBeDefined();

    const analyzeButton = screen.getByRole("button", { name: "Read the menu" });
    await user.click(analyzeButton);

    await waitFor(() => {
      expect(api.createRestaurantMenuAnalysis).toHaveBeenCalledWith(
        [pngFile],
        undefined,
      );
    });
  });

  it("handles a mix of PDF and multiple PNG images together", async () => {
    const user = userEvent.setup();
    const pdfFile = createFakeFile("drinks.pdf", "application/pdf");
    const pngFile1 = createFakeFile("starters.png", "image/png");
    const pngFile2 = createFakeFile("mains.png", "image/png");

    const mockDraft: MenuDraft = {
      id: "menu-draft-mixed",
      editToken: "token-mixed",
      status: "processing",
      restaurantName: "",
      sourceLabel: "Uploaded menu",
      sourceFiles: [],
      sourceCapturedAt: new Date().toISOString(),
      originalLanguage: "en",
      sections: [],
      createdAt: new Date().toISOString(),
      originalDeleteAt: new Date().toISOString(),
    };

    vi.mocked(api.createRestaurantMenuAnalysis).mockResolvedValueOnce(mockDraft);

    const { container } = render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const fileInput = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [pdfFile, pngFile1, pngFile2] } });

    expect(await screen.findByText("drinks.pdf")).toBeDefined();
    expect(screen.getByText("starters.png")).toBeDefined();
    expect(screen.getByText("mains.png")).toBeDefined();

    const analyzeButton = screen.getByRole("button", { name: "Read the menu" });
    await user.click(analyzeButton);

    await waitFor(() => {
      expect(api.createRestaurantMenuAnalysis).toHaveBeenCalledWith(
        [pdfFile, pngFile1, pngFile2],
        undefined,
      );
    });
  });

  it("handles discovering a menu by pasting a website URL", async () => {
    const mockDraft: MenuDraft = {
      id: "menu-draft-greta",
      editToken: "token-greta",
      status: "processing",
      restaurantName: "Greta",
      sourceLabel: "Website menu",
      sourceFiles: [],
      sourceCapturedAt: new Date().toISOString(),
      originalLanguage: "ca",
      sections: [],
      createdAt: new Date().toISOString(),
      originalDeleteAt: new Date().toISOString(),
    };

    vi.mocked(api.discoverMenuByUrl).mockResolvedValueOnce(mockDraft);

    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    const urlInput = screen.getByRole("textbox", { name: "Or paste its link" });
    fireEvent.change(urlInput, {
      target: { value: "https://www.restaurantgreta.com/cat/catala-carta-restaurant-greta" },
    });

    const submitUrlBtn = screen.getByRole("button", { name: "Search" });
    fireEvent.click(submitUrlBtn);

    await waitFor(() => {
      expect(api.discoverMenuByUrl).toHaveBeenCalledWith(
        "https://www.restaurantgreta.com/cat/catala-carta-restaurant-greta",
        undefined,
      );
    });
  });

  it("treats custom restaurant as regular candidate and discovers it via search query", async () => {
    localStorage.setItem(
      "vegan-tools-custom-restaurants",
      JSON.stringify([
        {
          id: "custom-alcoi-123",
          name: "El noi d'Alcoi Laforja",
          address: "Carrer de Laforja, 10, Barcelona",
          latitude: 41.398,
          longitude: 2.147,
          provider: "custom",
          isFeatured: false,
        },
      ]),
    );

    render(
      <MemoryRouter>
        <MenuReaderPage />
      </MemoryRouter>
    );

    // Initial state: custom restaurant is NOT in the featured list or initial results list
    expect(screen.queryByText("El noi d'Alcoi Laforja")).toBeNull();

    // When the user searches for it in the search input
    const searchInput = screen.getByRole("textbox", { name: /search for a restaurant/i });
    fireEvent.change(searchInput, { target: { value: "Alcoi" } });
    const searchButton = screen.getByRole("button", { name: /search restaurants/i });
    fireEvent.click(searchButton);

    // Now it appears in the results
    expect(await screen.findByText("El noi d'Alcoi Laforja")).toBeDefined();
    expect(screen.getByText(/Carrer de Laforja/)).toBeDefined();

    localStorage.removeItem("vegan-tools-custom-restaurants");
  });
});
