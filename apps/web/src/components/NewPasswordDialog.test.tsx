// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import NewPasswordDialog from "./NewPasswordDialog";
import * as authModule from "../auth";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("saves the new password, and stays open to say why when it can not", async () => {
  const setNewPassword = vi.fn().mockResolvedValueOnce({ error: "Too easy" }).mockResolvedValueOnce({});
  vi.spyOn(authModule, "useAuth").mockReturnValue({ setNewPassword } as unknown as authModule.AuthContextValue);
  const onClose = vi.fn();
  render(<NewPasswordDialog onClose={onClose} />);
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: "secret-2" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Too easy");
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
  expect(setNewPassword).toHaveBeenLastCalledWith("secret-2");
});
