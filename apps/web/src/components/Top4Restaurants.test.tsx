// @vitest-environment jsdom
import { afterEach, describe, expect, it, beforeEach, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Top4Restaurants } from "./Top4Restaurants";
import * as apiModule from "../api";
import * as authModule from "../auth";
import * as diaryModule from "../utils/diary";
import { getCachedRestaurant } from "../utils/restaurantCache";
import { getRestaurantDiet, type RestaurantCandidate } from "@vegan-tools/domain";

describe("Top4Restaurants component with universal restaurant discovery", () => {
  const mockUser = {
    id: "user-top4-test",
    username: "top4_tester",
    name: "top4_tester",
  };

  afterEach(cleanup);

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      user: mockUser,
      session: null,
      token: "test-token",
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
    vi.spyOn(apiModule, "fetchUserTop4").mockResolvedValue([]);
    vi.spyOn(apiModule, "saveUserTop4Api").mockResolvedValue([]);
  });

  it("allows searching for any uncurated restaurant and adding it to Top 4", async () => {
    const uncuratedRestaurant: RestaurantCandidate = {
      id: "node-55555",
      name: "Super Tacos Veganos",
      address: "Carrer del Sol, 10, Barcelona",
      latitude: 41.39,
      longitude: 2.16,
      mapUrl: "https://www.openstreetmap.org/node/55555",
      provider: "openstreetmap",
      cuisine: "mexican",
      isVegan: true,
    };

    vi.spyOn(apiModule, "searchRestaurants").mockResolvedValue([uncuratedRestaurant]);

    render(
      <MemoryRouter>
        <Top4Restaurants />
      </MemoryRouter>,
    );

    // An empty place opens the search
    const editBtn = screen.getAllByRole("button", { name: "Add one" })[0]!;
    fireEvent.click(editBtn);

    // Search input should appear
    const input = screen.getByPlaceholderText(/Search restaurant name/i);
    fireEvent.change(input, { target: { value: "Super Tacos" } });

    // Wait for debounced search results to show
    await waitFor(() => {
      expect(screen.getByText("Super Tacos Veganos")).toBeDefined();
    });

    // Click candidate to add it
    const candidateBtn = screen.getByRole("button", { name: /Super Tacos Veganos/i });
    fireEvent.click(candidateBtn);

    // Candidate should now be pinned in the Top 4 grid
    expect(await screen.findByText("Super Tacos Veganos")).toBeDefined();
  });

  it("does not say that a place of the diary is vegan when nothing else is known about it", () => {
    vi.spyOn(diaryModule, "getDiaryLogs").mockReturnValue([
      { id: "log-1", userId: mockUser.id, restaurantId: "node-7", restaurantName: "Bar Manolo", createdAt: "2026-12-01" } as diaryModule.RestaurantVisitLog,
    ]);
    vi.spyOn(apiModule, "searchRestaurants").mockResolvedValue([]);
    render(
      <MemoryRouter>
        <Top4Restaurants />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Add one" })[0]!);
    fireEvent.change(screen.getByPlaceholderText(/Search restaurant name/i), { target: { value: "Manolo" } });
    fireEvent.click(screen.getByRole("button", { name: /Bar Manolo/i }));

    const saved = getCachedRestaurant("node-7")!;
    expect(saved.name).toBe("Bar Manolo");
    expect(getRestaurantDiet(saved)).toBeUndefined();
    expect(vi.mocked(apiModule.saveUserTop4Api).mock.lastCall?.[1][0]).not.toHaveProperty("isVegan");
  });

  it("never leaves out of the account a favourite that this device no longer knows", () => {
    diaryModule.setUserTop4(["node-gone", "asante-bcn", "vrutal-bcn"], mockUser.id);
    render(<Top4Restaurants />, { wrapper: MemoryRouter });
    fireEvent.click(screen.getByRole("button", { name: "Edit favourites" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove: Vrutal" }));
    const sent = vi.mocked(apiModule.saveUserTop4Api).mock.lastCall?.[1].map((place) => place.id);
    expect(sent).toEqual(["node-gone", "asante-bcn"]);
  });
});
