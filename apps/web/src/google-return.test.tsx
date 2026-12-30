// @vitest-environment jsdom
/** Signing in with Google leaves the page. Every `load` here is the app starting again in the same tab. */
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { RestaurantCandidate, RestaurantReview } from "@vegan-tools/domain";

const supabase = vi.hoisted(() => {
  const listeners: Array<(event: string, session: unknown) => void> = [];
  return {
    listeners,
    auth: {
      getSession: () => Promise.resolve({ data: { session: null } }),
      onAuthStateChange: (listener: (event: string, session: unknown) => void) => {
        listeners.push(listener);
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      signInWithOAuth: vi.fn(),
    },
  };
});
vi.mock("@supabase/supabase-js", () => ({ createClient: () => supabase }));

const api = vi.hoisted(() => ({
  getRestaurantReviews: vi.fn(),
  fetchUserVisits: vi.fn(),
}));
vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), ...api }));

const place = (id: string): RestaurantCandidate => ({
  id,
  name: `Local ${id}`,
  address: "Carrer dels Àngels 3, Barcelona",
  latitude: 41.383,
  longitude: 2.168,
  mapUrl: "https://maps.example.com",
  provider: "openstreetmap",
});
const session = (created = "2026-01-01") => ({
  access_token: "t",
  user: { id: "user-1", email: "ada@example.com", created_at: new Date(created).toISOString(), user_metadata: { username: "ada" } },
});
const giveReviews = (reviews: Partial<RestaurantReview>[]) =>
  api.getRestaurantReviews.mockResolvedValue({
    reviews,
    stats: { averageLeaves: 0, totalReviews: reviews.length, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
  });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  // A browser that has had a session: the SDK starts with the page.
  localStorage.setItem("sb-test-auth-token", "{}");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test-key");
  supabase.auth.signInWithOAuth.mockResolvedValue({ error: null });
  api.fetchUserVisits.mockResolvedValue([]);
  giveReviews([]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  window.location.hash = "";
});

async function load(placeId: string, cameWithSession = false) {
  cleanup();
  supabase.listeners.length = 0;
  vi.resetModules();
  window.location.hash = cameWithSession ? "#access_token=x&token_type=bearer" : "";
  const { AuthProvider } = await import("./auth");
  const { setLanguage } = await import("./i18n");
  const { RestaurantReviews } = await import("./components/RestaurantReviews");
  setLanguage("ca");
  render(<StrictMode><AuthProvider><RestaurantReviews restaurant={place(placeId)} /></AuthProvider></StrictMode>);
  await vi.waitFor(() => expect(supabase.listeners.length).toBeGreaterThan(0));
}
const signIn = (created?: string) => act(async () => supabase.listeners.at(-1)!("SIGNED_IN", session(created)));
const leaveForGoogle = async (button: string) => {
  fireEvent.click(await screen.findByRole("button", { name: button }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Continua amb Google/ })));
  expect(supabase.auth.signInWithOAuth).toHaveBeenCalled();
};
const visitForm = () => screen.queryByRole("slider", { name: "Puntuació" });
/** Time enough for a dialog that should not open. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

it("opens the visit when coming back from Google, and only once", async () => {
  await load("a");
  await leaveForGoogle("Hi he estat");
  expect(visitForm()).toBeNull();

  await load("a", true);
  await settle();
  expect(visitForm()).toBeNull();
  await signIn();
  await vi.waitFor(() => expect(visitForm()).not.toBeNull());

  await load("a", true);
  await signIn();
  await settle();
  expect(visitForm()).toBeNull();
});

it("finds the place with the other form of its id", async () => {
  await load("featured-a");
  await leaveForGoogle("Hi he estat");
  await load("a", true);
  await signIn();
  await vi.waitFor(() => expect(visitForm()).not.toBeNull());
});

it("saves the place in the list only when the person has signed in", async () => {
  await load("a");
  await leaveForGoogle("M'agrada");
  expect(localStorage.getItem("vt_restaurant_lists") ?? "").not.toContain('"a"');

  await load("a", true);
  await signIn();
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "M'agrada" }).getAttribute("aria-pressed")).toBe("true"));
});

it("does not open anything later when the sign-in was abandoned", async () => {
  await load("a");
  await leaveForGoogle("Hi he estat");
  // Back without signing in, and signing in later from somewhere else.
  await load("a");
  await load("a", true);
  await signIn();
  await settle();
  expect(visitForm()).toBeNull();
});

it("does not open anything in another place, nor after a long time", async () => {
  await load("a");
  await leaveForGoogle("Hi he estat");
  await load("b", true);
  await signIn();
  await settle();
  expect(visitForm()).toBeNull();

  await load("a");
  // Signed out again in this page: Supabase says so.
  await act(async () => supabase.listeners.at(-1)!("SIGNED_OUT", null));
  await leaveForGoogle("Hi he estat");
  const later = Date.now() + 16 * 60_000;
  vi.spyOn(Date, "now").mockReturnValue(later);
  await load("a", true);
  await signIn();
  await settle();
  vi.restoreAllMocks();
  expect(visitForm()).toBeNull();
});

it("shows the visits, and not a new one, to who had already reviewed the place", async () => {
  await load("a");
  await leaveForGoogle("Hi he estat");
  giveReviews([{ id: "r", restaurantId: "a", userId: "user-1", userName: "@ada", leavesScore: 3, comment: "Molt bo", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" }]);
  await load("a", true);
  await signIn();
  expect(await screen.findByRole("button", { name: "Apunta una altra visita" })).toBeDefined();
  expect(visitForm()).toBeNull();
});

it("waits for the welcome of a new account", async () => {
  await load("a");
  await leaveForGoogle("Hi he estat");
  await load("a", true);
  await signIn(new Date().toISOString());
  await settle();
  expect(visitForm()).toBeNull();
  const { finishOnboarding } = await import("./utils/onboarding");
  act(() => finishOnboarding("user-1"));
  await vi.waitFor(() => expect(visitForm()).not.toBeNull());
});
