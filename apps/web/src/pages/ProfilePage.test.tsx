// @vitest-environment jsdom
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ProfilePage } from "./ProfilePage";
import { saveVisitLog, setUserTop4 } from "../utils/diary";
import { toggleLiked } from "../utils/userLists";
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

describe("ProfilePage", () => {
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
    expect(screen.getByRole("heading", { name: "Your vegan diary" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Sign in / Create account" })).toBeDefined();
    expect(screen.getByRole("link", { name: /Settings/ })).toBeDefined();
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
    expect(screen.getByRole("heading", { name: "My favourites" })).toBeDefined();
    expect(screen.getByRole("button", { name: "4.5 leaves: 1 visit" })).toBeDefined();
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
    fireEvent.click(await screen.findByRole("tab", { name: "Reviews" }));
    await screen.findByText("Lovely burgers");
    // The review does not say the name of the place: this device knows it.
    fireEvent.click(screen.getByRole("button", { name: "Options: Asante" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete review" }));

    await waitFor(() => expect(alert).toHaveBeenCalledWith("Failed to delete review"));
    expect(screen.getByText("Lovely burgers")).toBeDefined();
    vi.unstubAllGlobals();
  });

  const signIn = () =>
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      user: { id: "user-123", username: "vegi_chef", name: "@vegi_chef" },
      token: "mock-token",
    } as unknown as authModule.AuthContextValue);
  const visit = { userId: "user-123", restaurantId: "a", restaurantName: "Asante", rating: 4 };
  const open = () => render(<ProfilePage />, { wrapper: MemoryRouter });

  it("puts the visits by month, the last one first, and those without a date at the end", async () => {
    signIn();
    saveVisitLog({ ...visit, restaurantName: "No day" });
    saveVisitLog({ ...visit, restaurantName: "Old", visitDate: "2025-03-01" });
    saveVisitLog({ ...visit, restaurantName: "New", visitDate: "2025-12-31" });
    open();
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 3 }).map((title) => title.textContent)).toEqual(["December 2025", "March 2025", "No date"]));
    expect(screen.getAllByRole("heading", { level: 4 }).map((title) => title.textContent)).toEqual(["New", "Old", "No day"]);
  });

  it("filters the diary behind one button, which says how many filters are on", async () => {
    signIn();
    saveVisitLog({ ...visit, restaurantName: "Burger place", cuisine: "burger", visitDate: "2025-12-01", rating: 3 });
    saveVisitLog({ ...visit, restaurantName: "Pizza place", cuisine: "pizza", visitDate: "2025-12-02", rating: 5 });
    open();
    expect(screen.queryByRole("group", { name: "Rating" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filter diary" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Lowest rating" }), { target: { value: "4" } });
    expect(screen.queryByText("Burger place")).toBeNull();
    expect(screen.getByText("Pizza place")).toBeDefined();
    expect(screen.getByRole("button", { name: "Filter diary (1)" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "2026" }));
    expect(screen.getByText("No visit matches.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Show them all" }));
    expect(screen.getByText("Burger place")).toBeDefined();
  });

  it("keeps the lowest rating under the highest one", () => {
    signIn();
    saveVisitLog({ ...visit, visitDate: "2026-12-01" });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Filter diary" }));
    const lowest = screen.getByRole<HTMLSelectElement>("combobox", { name: "Lowest rating" });
    const highest = screen.getByRole<HTMLSelectElement>("combobox", { name: "Highest rating" });
    expect([...lowest.options].map((option) => option.value)).toEqual(["0.5", "1", "1.5", "2", "2.5", "3", "3.5", "4", "4.5", "5"]);
    fireEvent.change(highest, { target: { value: "2" } });
    fireEvent.change(lowest, { target: { value: "3.5" } });
    expect([lowest.value, highest.value]).toEqual(["3.5", "3.5"]);
    fireEvent.change(highest, { target: { value: "1" } });
    expect([lowest.value, highest.value]).toEqual(["1", "1"]);
  });

  it("filters the diary from the chart, and shows it from the reviews tab", () => {
    signIn();
    saveVisitLog({ ...visit, restaurantName: "Three", visitDate: "2026-12-01", rating: 3 });
    saveVisitLog({ ...visit, restaurantName: "Five", visitDate: "2026-12-02", rating: 5 });
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Reviews" }));
    fireEvent.click(screen.getByRole("button", { name: "3 leaves: 1 visit" }));
    expect(screen.getByRole("tab", { name: "Diary" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Three")).toBeDefined();
    expect(screen.queryByText("Five")).toBeNull();
    // The same bar again takes the filter away.
    fireEvent.click(screen.getByRole("button", { name: "3 leaves: 1 visit" }));
    expect(screen.getByText("Five")).toBeDefined();
  });

  it("signs out from the profile", () => {
    const signOut = vi.fn();
    vi.spyOn(authModule, "useAuth").mockReturnValue({ user: { id: "user-123", username: "vegi_chef", name: "@vegi_chef" }, token: "mock-token", signOut } as unknown as authModule.AuthContextValue);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
  });

  it("opens a visit to correct it, and deletes it after asking", async () => {
    signIn();
    vi.stubGlobal("confirm", () => true);
    saveVisitLog({ ...visit, visitDate: "2025-12-01", notes: "Nice" });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Options: Asante" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog")).toBeDefined();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Delete visit", hidden: true }));
    await waitFor(() => expect(screen.queryByText("Nice")).toBeNull());
    vi.unstubAllGlobals();
  });

  it("does not say that there are no reviews when they could not be loaded", async () => {
    signIn();
    vi.mocked(api.getUserReviews).mockRejectedValueOnce(new Error("offline"));
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Reviews" }));
    const reviewsTab = within(screen.getByRole("tabpanel", { name: "Reviews" }));
    expect(await reviewsTab.findByText(/could not be loaded/)).toBeDefined();
    expect(screen.queryByText(/not reviewed any/)).toBeNull();
    fireEvent.click(reviewsTab.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "Find a restaurant" })).toBeDefined();
  });

  it("keeps the text of the review when the visit that is edited has no notes", async () => {
    signIn();
    vi.mocked(api.getUserReviews).mockResolvedValueOnce([
      { id: "r1", restaurantId: "a", userId: "user-123", userName: "vegi_chef", userLifestyle: "vegan", leavesScore: 4, comment: "Great soup", createdAt: "2025-12-01T10:00:00Z", updatedAt: "2025-12-01T10:00:00Z" },
    ] as never);
    saveVisitLog({ ...visit, visitDate: "2025-11-01" });
    open();
    await screen.findByText("Great soup");
    const diary = within(screen.getByRole("tabpanel", { name: "Diary" }));
    fireEvent.click(diary.getByRole("button", { name: "Options: Asante" }));
    fireEvent.click(diary.getByRole("button", { name: "Edit" }));
    expect(within(screen.getByRole("dialog")).getByDisplayValue("Great soup")).toBeDefined();
  });

  it("invites a new account to find a place, without empty tabs", async () => {
    signIn();
    open();
    expect(await screen.findByRole("link", { name: "Find a restaurant" })).toBeDefined();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Add one" })).toHaveLength(4);
  });

  it("opens a list with its places, and takes one out", async () => {
    signIn();
    toggleLiked("asante-bcn");
    open();
    fireEvent.click(screen.getByRole("button", { name: /Liked/ }));
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: /Asante/ }).getAttribute("href")).toBe("/restaurant/asante-bcn");
    fireEvent.click(screen.getByRole("button", { name: "Remove from list: Asante" }));
    expect(await screen.findByText("No restaurants in this list yet.")).toBeDefined();
  });
});
