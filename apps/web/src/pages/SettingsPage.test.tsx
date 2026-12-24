// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SettingsPage } from "./SettingsPage";
import { deleteAccountApi } from "../api";
import { getDiaryLogs, saveVisitLog } from "../utils/diary";

const signOut = vi.hoisted(() => vi.fn());

vi.mock("../api", () => ({ deleteAccountApi: vi.fn(), exportAccountApi: vi.fn() }));
vi.mock("../auth", () => ({
  isCloudAuthEnabled: true,
  useAuth: () => ({
    user: { id: "user-123", username: "vegi_chef", name: "vegi_chef" },
    token: "mock-token",
    signOut,
    updateUsername: vi.fn(),
  }),
}));

describe("SettingsPage: deleting the account", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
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
