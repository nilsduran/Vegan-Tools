// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OnboardingModal } from "./OnboardingModal";
import * as authModule from "../auth";

const updateUsername = vi.fn();
const user = { id: "u1", username: "vegi_1234", name: "vegi_1234" };

beforeEach(() => {
  localStorage.clear();
  updateUsername.mockReset();
  vi.spyOn(authModule, "useAuth").mockReturnValue({ updateUsername } as unknown as authModule.AuthContextValue);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("asks for the language, the username and how the person identifies, and keeps the answers", async () => {
  updateUsername.mockResolvedValue({});
  const onClose = vi.fn();
  render(<OnboardingModal user={user} onClose={onClose} />);
  expect(screen.getByRole("dialog", { name: "Choose the language" })).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  const next = screen.getByRole<HTMLButtonElement>("button", { name: "Continue" });
  expect(next.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "carla" } });
  fireEvent.click(next);

  expect(screen.getByRole("dialog", { name: "How do you identify?" })).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: /Vegetarian/ }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(updateUsername).toHaveBeenCalledWith("carla");
  expect(localStorage.getItem("vegan_tools_lifestyle_identity")).toBe("vegetarian");
});

it("goes back to the username when it can not be used, and says why", async () => {
  updateUsername.mockResolvedValue({ error: "Username is already taken." });
  const onClose = vi.fn();
  render(<OnboardingModal user={{ ...user, username: "carla" }} onClose={onClose} initialStep={2} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "marta" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Username is already taken.");
  expect(screen.getByRole("dialog", { name: "Choose your username" })).toBeDefined();
  expect(onClose).not.toHaveBeenCalled();
});
