// @vitest-environment jsdom
/** Who has no session does not download the sign-in SDK while the page draws; who may have one does it at once. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const createClient = vi.hoisted(() => vi.fn(() => ({
  auth: {
    getSession: () => Promise.resolve({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
})));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  createClient.mockClear();
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test-key");
  vi.resetModules();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  window.location.hash = "";
});

async function start() {
  const auth = await import("./auth");
  const Probe = () => <p>{auth.useAuth().loading ? "loading" : "ready"}</p>;
  render(<auth.AuthProvider><Probe /></auth.AuthProvider>);
  await act(() => vi.advanceTimersByTimeAsync(0));
  return auth;
}

it("is ready at once without a session, and downloads the SDK a moment later", async () => {
  await start();
  screen.getByText("ready");
  expect(createClient).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(3_000));
  expect(createClient).toHaveBeenCalledOnce();
});

it("downloads it as soon as something asks, such as the sign-in dialog", async () => {
  const auth = await start();
  auth.prefetchSupabase();
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(createClient).toHaveBeenCalledOnce();
});

it("downloads it with the page for who has a session, or comes from a sign-in link", async () => {
  localStorage.setItem("sb-test-auth-token", "{}");
  await start();
  expect(createClient).toHaveBeenCalledOnce();

  cleanup();
  localStorage.clear();
  createClient.mockClear();
  vi.resetModules();
  window.location.hash = "#access_token=x";
  await start();
  expect(createClient).toHaveBeenCalledOnce();
});
