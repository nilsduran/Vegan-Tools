// @vitest-environment jsdom
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ProfilePage } from "./ProfilePage";
import { saveVisitLog, setUserTop4 } from "../utils/diary";
import * as api from "../api";
import * as authModule from "../auth";

vi.mock("../api", () => ({
  getUserReviews: vi.fn().mockResolvedValue([]),
  deleteRestaurantReview: vi.fn().mockResolvedValue(undefined),
  fetchUserVisits: vi.fn().mockResolvedValue([]),
  saveUserVisitApi: vi.fn(),
  deleteUserVisitApi: vi.fn().mockResolvedValue(true),
  fetchUserTop4: vi.fn().mockResolvedValue([]),
  saveUserTop4Api: vi.fn().mockResolvedValue([]),
}));

describe("ProfilePage with Letterboxd Diary & Top 4", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders auth required callout when not logged in", () => {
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
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("heading", { name: /My Profile/i })).toBeNull();
    expect(screen.getByRole("heading", { name: /Sign in to manage your reviews/i })).toBeDefined();
    expect(screen.getByText(/Showcase your 4 essential spots/i)).toBeDefined();
  });

  it("displays Top 4, rating histogram and visit logs when logged in", () => {
    const mockUser = {
      id: "user-123",
      username: "vegi_chef",
      name: "@vegi_chef",
    };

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
      rating: 4.5,
      notes: "Phenomenal brunch and burgers!",
      dishesTried: ["Roots Burger"],
    });

    setUserTop4(["asante-bcn"], mockUser.id);

    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: /vegi_chef/i })).toBeDefined();
    expect(screen.getByText(/Favourite restaurants|Restaurants preferits/i)).toBeDefined();
    expect(screen.getByText(/Rating distribution/i)).toBeDefined();
    expect(screen.getByText(/Phenomenal brunch and burgers!/i)).toBeDefined();
    expect(screen.getByText(/Roots Burger/i)).toBeDefined();
  });

  it("tells in plain words that a review could not be deleted, and keeps it", async () => {
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      user: { id: "user-123", username: "vegi_chef", name: "@vegi_chef" },
      token: "mock-token",
    } as unknown as authModule.AuthContextValue);
    vi.mocked(api.getUserReviews).mockResolvedValueOnce([
      {
        id: "review-1",
        restaurantId: "asante-bcn",
        userId: "user-123",
        userName: "@vegi_chef",
        leavesScore: 4,
        comment: "Lovely burgers",
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:00:00.000Z",
      } as Awaited<ReturnType<typeof api.getUserReviews>>[number],
    ]);
    vi.mocked(api.deleteRestaurantReview).mockRejectedValueOnce(
      new Error("Could not reach the Vegan Tools API at https://api.example. Browser error: TypeError: Failed to fetch."),
    );
    vi.stubGlobal("confirm", () => true);
    const alert = vi.fn();
    vi.stubGlobal("alert", alert);

    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );
    await screen.findByText("Lovely burgers");
    fireEvent.click(screen.getByRole("button", { name: "Delete review" }));

    await waitFor(() => expect(alert).toHaveBeenCalledWith("Failed to delete review"));
    expect(screen.getByText("Lovely burgers")).toBeDefined();
    vi.unstubAllGlobals();
  });
});
