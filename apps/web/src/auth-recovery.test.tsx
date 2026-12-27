// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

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
      updateUser: vi.fn().mockResolvedValue({ error: null }),
    },
  };
});
vi.mock("@supabase/supabase-js", () => ({ createClient: () => supabase }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it("asks for another password when the person comes from the link of the email", async () => {
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test-key");
  vi.resetModules();
  const { AuthProvider, useAuth } = await import("./auth");
  const Probe = () => {
    const { isRecovering, setNewPassword } = useAuth();
    return <button onClick={() => void setNewPassword?.("secret-2")}>{isRecovering ? "recovering" : "nothing"}</button>;
  };
  render(<AuthProvider><Probe /></AuthProvider>);
  await vi.waitFor(() => expect(supabase.listeners).toHaveLength(1));
  expect(screen.getByRole("button").textContent).toBe("nothing");
  act(() => supabase.listeners[0]!("PASSWORD_RECOVERY", null));
  screen.getByText("recovering").click();
  await vi.waitFor(() => expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: "secret-2" }));
});
