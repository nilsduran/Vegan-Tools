// @vitest-environment jsdom
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { FEATURED_RESTAURANTS } from "@vegan-tools/domain";
import { RestaurantDetailPage } from "./RestaurantDetailPage";
import { saveVisitLog } from "../utils/diary";
import { saveCachedRestaurant } from "../utils/restaurantCache";
import * as authModule from "../auth";
import * as apiModule from "../api";

describe("RestaurantDetailPage", () => {
  const mockUser = {
    id: "user-test-detail",
    username: "foodie_vegi",
    name: "@foodie_vegi",
  };

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(apiModule, "getRecentRestaurantMenus").mockResolvedValue([]);
    vi.spyOn(apiModule, "getRestaurantReviews").mockResolvedValue({
      reviews: [],
      stats: { averageLeaves: 0, totalReviews: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders curated restaurant details and back link", async () => {
    render(
      <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Asante")).toBeDefined();
    expect(screen.getAllByText(/Vegan/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Directions/ })).toBeDefined();
    expect(screen.getByRole("button", { name: "Been here" })).toBeDefined();
  });

  it("shows a restaurant of the catalogue as people have corrected it", async () => {
    const asante = FEATURED_RESTAURANTS.find((r) => r.id === "asante-bcn")!;
    vi.spyOn(apiModule, "getRestaurantById").mockResolvedValue({ ...asante, openingHours: "Tu 10:00-11:00" });
    render(
      <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Tue: 10:00–11:00/)).toBeDefined();
  });

  it("takes away the dishes of the app when the place is no longer known to be vegan", async () => {
    let answerNone = () => {};
    vi.spyOn(apiModule, "getRestaurantMenu").mockImplementation((_id, onNone) =>
      new Promise((resolve) => {
        answerNone = () => {
          onNone?.();
          resolve(null);
        };
      }),
    );
    render(
      <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/vegan dishes/)).toBeDefined();
    answerNone();
    expect(await screen.findByText("Its menu has not been read yet.")).toBeDefined();
    expect(screen.queryByText(/vegan dishes/)).toBeNull();
  });

  it("resolves and renders non-curated / OpenStreetMap restaurant via getRestaurantById", async () => {
    vi.spyOn(apiModule, "getRestaurantById").mockResolvedValue({
      id: "node-99999",
      name: "El Cafè de la Terra",
      address: "Carrer de Gràcia, 45, Barcelona",
      latitude: 41.401,
      longitude: 2.158,
      mapUrl: "https://www.openstreetmap.org/node/99999",
      provider: "openstreetmap",
      cuisine: "brunch",
      isVegan: true,
      openingHours: "Mo-Fr 09:00-19:00",
    });

    render(
      <MemoryRouter initialEntries={["/restaurant/node-99999"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("El Cafè de la Terra")).toBeDefined();
    expect(screen.getByText("Carrer de Gràcia, 45, Barcelona")).toBeDefined();
    expect(screen.getByText(/Brunch/)).toBeDefined();
    expect(screen.getByText("Mon–Fri: 09:00–19:00")).toBeDefined();
  });

  it("opens the person's visits from their own rating", async () => {
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      user: mockUser,
      session: null,
      token: "mock-token",
      loading: false,
      signInWithGoogle: vi.fn(),
      signInWithApple: vi.fn(),
      signInWithMagicLink: vi.fn(),
      signInWithPassword: vi.fn(),
      signUpWithPassword: vi.fn(),
      signOut: vi.fn(),
      loginWithUsername: vi.fn(),
      updateUsername: vi.fn(),
      loginAsDemoUser: vi.fn(),
    });

    saveVisitLog({
      userId: mockUser.id,
      restaurantId: "asante-bcn",
      restaurantName: "Asante",
      visitDate: "2026-09-08",
      rating: 4.8,
      notes: "The beyond burger was super juicy!",
      dishesTried: ["Burger", "Fries"],
    });

    render(
      <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const titles = await screen.findAllByText("Asante");
    expect(titles.length).toBeGreaterThan(0);
    expect(screen.queryByText(/The beyond burger was super juicy!/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Your visits: 4.8 out of 5 leaves/ }));
    expect(await screen.findByText(/The beyond burger was super juicy!/i)).toBeDefined();
    expect(screen.getByText("Burger · Fries")).toBeDefined();
  });

  it("opens the visit dialog while logged in", async () => {
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      user: mockUser,
      session: null,
      token: "mock-token",
      loading: false,
      signInWithGoogle: vi.fn(),
      signInWithApple: vi.fn(),
      signInWithMagicLink: vi.fn(),
      signInWithPassword: vi.fn(),
      signUpWithPassword: vi.fn(),
      signOut: vi.fn(),
      loginWithUsername: vi.fn(),
      updateUsername: vi.fn(),
      loginAsDemoUser: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Been here" }));

    expect(screen.getByRole("dialog", { name: "Asante Log a visit" })).toBeDefined();
    expect(screen.getByRole("button", { name: /Save visit/i })).toBeDefined();
  });

  it("asks to sign in to log a visit while logged out", async () => {
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      user: null,
      session: null,
      token: null,
      loading: false,
      signInWithGoogle: vi.fn(),
      signInWithApple: vi.fn(),
      signInWithMagicLink: vi.fn(),
      signInWithPassword: vi.fn(),
      signUpWithPassword: vi.fn(),
      signOut: vi.fn(),
      loginWithUsername: vi.fn(),
      updateUsername: vi.fn(),
      loginAsDemoUser: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Been here" }));

    // Should render AuthDialog modal
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(screen.getByText(/Sign in to rate/i)).toBeDefined();
  });

  it("shows the rating of the place once, with the reviews in it", async () => {
    vi.spyOn(apiModule, "getRestaurantReviews").mockResolvedValue({
      reviews: [],
      stats: { averageLeaves: 1, totalReviews: 40, distribution: { 1: 40, 2: 0, 3: 0, 4: 0, 5: 0 } },
    });
    render(
      <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(Number.parseFloat(screen.getByRole("img", { name: /out of 5 leaves/ }).getAttribute("aria-label")!)).toBeLessThan(4));
  });

  it("does not say a vegetarian place is vegan because of its name", async () => {
    vi.spyOn(apiModule, "getRestaurantById").mockResolvedValue({
      id: "node-77",
      name: "Restaurante Vegetariano y Vegano",
      address: "Carrer Major, 1, Barcelona",
      latitude: 41.39,
      longitude: 2.16,
      mapUrl: "https://www.openstreetmap.org/node/77",
      provider: "openstreetmap",
      isVegetarian: true,
    } as never);
    render(
      <MemoryRouter initialEntries={["/restaurant/node-77"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Vegetarian")).toBeDefined();
    expect(screen.queryByText("100% Vegan")).toBeNull();
  });

  it("asks to sign in before saving a place", async () => {
    render(
      <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Want to go" }));
    expect(screen.getByRole("dialog", { name: "Sign in to save this place" })).toBeDefined();
  });

  it("says the restaurant was not found instead of showing whichever place a search returns", async () => {
    vi.spyOn(apiModule, "getRestaurantById").mockResolvedValue(null);
    vi.spyOn(apiModule, "getCuratedRestaurants").mockResolvedValue([]);
    vi.spyOn(apiModule, "searchRestaurants").mockResolvedValue([{
      id: "node-123",
      name: "Somewhere Else",
      address: "Far away",
      latitude: 0,
      longitude: 0,
      mapUrl: "https://www.openstreetmap.org/node/123",
      provider: "openstreetmap",
    }]);

    render(
      <MemoryRouter initialEntries={["/restaurant/broken-link-id"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Restaurant not found/i)).toBeDefined();
    expect(screen.queryByText("Somewhere Else")).toBeNull();
  });

  describe("when the API says the venue has closed", () => {
    beforeEach(() => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(
        JSON.stringify({ code: "RESTAURANT_CLOSED", message: "This establishment is permanently closed." }),
        { status: 404 },
      )));
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const open = () => render(
      <MemoryRouter initialEntries={["/restaurant/node-777"]}>
        <Routes>
          <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    it("says so instead of 'not found', without searching elsewhere", async () => {
      const search = vi.spyOn(apiModule, "searchRestaurants");
      open();

      expect(await screen.findByText("This restaurant is permanently closed")).toBeDefined();
      expect(screen.queryByText(/Restaurant not found/i)).toBeNull();
      expect(search).not.toHaveBeenCalled();
    });

    it("does not keep showing the venue the person came from", async () => {
      render(
        <MemoryRouter initialEntries={["/restaurant/asante-bcn"]}>
          <Link to="/restaurant/node-777">next</Link>
          <Routes>
            <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
          </Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByText("Asante")).toBeDefined();
      fireEvent.click(screen.getByText("next"));

      expect(await screen.findByText("This restaurant is permanently closed")).toBeDefined();
      expect(screen.queryByText("Asante")).toBeNull();
    });

    it("warns on the copy this browser had saved", async () => {
      saveCachedRestaurant({
        id: "node-777",
        name: "Closed Since",
        address: "Carrer Major, 1, Barcelona",
        latitude: 41.4,
        longitude: 2.1,
        mapUrl: "https://www.openstreetmap.org/node/777",
        provider: "openstreetmap",
      });
      open();

      expect(await screen.findByText(/This establishment is permanently closed/)).toBeDefined();
      expect(screen.getByText("Closed Since")).toBeDefined();
    });
  });
});
