// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SettingsPage } from "./SettingsPage";
import { deleteAccountApi } from "../api";
import { getDiaryLogs, saveVisitLog } from "../utils/diary";

const signOut = vi.hoisted(() => vi.fn());
const updateUsername = vi.hoisted(() => vi.fn());
const account = vi.hoisted(() => ({ user: null as null | { id: string; username: string; name: string } }));
const carla = { id: "user-123", username: "vegi_chef", name: "vegi_chef" };

vi.mock("../api", () => ({ deleteAccountApi: vi.fn(), exportAccountApi: vi.fn() }));
vi.mock("../auth", () => ({
  prefetchSupabase: vi.fn(),
  isCloudAuthEnabled: true,
  useAuth: () => ({
    user: account.user,
    token: "mock-token",
    signOut,
    updateUsername,
  }),
}));

describe("SettingsPage: deleting the account", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    account.user = carla;
    vi.stubGlobal("confirm", () => true);
    saveVisitLog({ userId: "user-123", restaurantId: "r1", restaurantName: "Asante", visitDate: "2026-12-20", rating: 4 });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const deleteAccount = () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete account and data" }));
  };

  // The server deletes in steps: when one fails, the earlier ones are already done.
  it("does not claim that everything is still there when it fails", async () => {
    vi.mocked(deleteAccountApi).mockRejectedValue(new Error("Request failed (500)"));
    deleteAccount();
    expect((await screen.findByRole("alert")).textContent).toBe("Your account could not be fully deleted. Please try again.");
    expect(signOut).not.toHaveBeenCalled();
    expect(getDiaryLogs("user-123")).toHaveLength(1);
  });

  it("clears this device and signs out when it works", async () => {
    vi.mocked(deleteAccountApi).mockResolvedValue(undefined);
    deleteAccount();
    await vi.waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(getDiaryLogs("user-123")).toHaveLength(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("SettingsPage", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    account.user = carla;
  });
  afterEach(cleanup);
  const open = () => render(<SettingsPage />, { wrapper: MemoryRouter });

  it("changes the username, and says why when it can not", async () => {
    updateUsername.mockResolvedValueOnce({ error: "Username is already taken." }).mockResolvedValueOnce({});
    open();
    fireEvent.click(screen.getByRole("button", { name: /Username/ }));
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "Carla Vegan" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Username is already taken.");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByLabelText("Username")).toBeNull());
    expect(updateUsername).toHaveBeenLastCalledWith("carlavegan");
  });

  it("keeps how the person identifies, and marks it", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Vegetarian" }));
    expect(screen.getByRole("button", { name: "Vegetarian" }).getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("vegan_tools_lifestyle_identity")).toBe("vegetarian");
    fireEvent.click(screen.getByRole("button", { name: "Vegan" }));
  });

  it("without an account, offers to sign in and has nothing to delete", () => {
    account.user = null;
    open();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete account and data" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in / Create account" }));
    expect(screen.getByRole("dialog", { name: "Hello again" })).toBeDefined();
  });
});
