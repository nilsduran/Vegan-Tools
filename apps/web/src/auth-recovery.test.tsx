// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  // A browser that has had a session: the SDK starts with the page.
  localStorage.setItem("sb-test-auth-token", "{}");
  supabase.listeners.length = 0;
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test-key");
  vi.resetModules();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  window.location.hash = "";
});

async function start() {
  const { AuthProvider, useAuth } = await import("./auth");
  const Probe = () => {
    const { isRecovering, setNewPassword } = useAuth();
    return <button onClick={() => void setNewPassword?.("secret-2")}>{isRecovering ? "recovering" : "nothing"}</button>;
  };
  render(<AuthProvider><Probe /></AuthProvider>);
  await vi.waitFor(() => expect(supabase.listeners).toHaveLength(1));
  return (event: string, session: unknown = null) => act(() => supabase.listeners[0]!(event, session));
}

it("asks for another password when the person comes from the link of the email, also after a reload", async () => {
  window.location.hash = "#access_token=x&type=recovery";
  const send = await start();
  expect(screen.getByRole("button").textContent).toBe("nothing");
  send("PASSWORD_RECOVERY");
  screen.getByText("recovering").click();
  await vi.waitFor(() => expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: "secret-2" }));

  cleanup();
  window.location.hash = "";
  supabase.listeners.length = 0;
  vi.resetModules();
  await start();
  expect(screen.getByRole("button").textContent).toBe("recovering");
});

it("does not ask in the other tabs, which Supabase tells too", async () => {
  const send = await start();
  send("PASSWORD_RECOVERY");
  expect(screen.getByRole("button").textContent).toBe("nothing");
});

it("keeps the welcome pending for who confirms the email later, and starts it for a new Google account", async () => {
  const send = await start();
  const session = (id: string, created: Date) => ({ access_token: "t", user: { id, email: `${id}@example.com`, created_at: created.toISOString(), user_metadata: {} } });
  localStorage.setItem("vegan_tools_new_signup_by-email", "true");
  send("SIGNED_IN", session("by-email", new Date(Date.now() - 3_600_000)));
  expect(localStorage.getItem("vegan_tools_new_signup_by-email")).toBe("true");
  expect(localStorage.getItem("vegan_tools_onboarding_done_by-email")).toBeNull();
  send("SIGNED_IN", session("by-google", new Date()));
  expect(localStorage.getItem("vegan_tools_new_signup_by-google")).toBe("true");
  send("SIGNED_IN", session("old", new Date("2026-01-01")));
  expect(localStorage.getItem("vegan_tools_new_signup_old")).toBeNull();
});
