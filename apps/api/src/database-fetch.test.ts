import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { databaseFetch, onRejectedWrite } from "./database-fetch.js";

const DATABASE = "https://project.supabase.co";
const rejected = vi.fn();

const answer = (status: number, body: unknown = {}) =>
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));

describe("databaseFetch", () => {
  beforeEach(() => {
    rejected.mockReset();
    onRejectedWrite(rejected);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    onRejectedWrite(() => {});
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("reports the table of a rejected write, without its filters, and leaves the answer readable", async () => {
    answer(400, { code: "22P02", message: "invalid input syntax for type uuid" });
    const url = `${DATABASE}/rest/v1/restaurant_visits?user_id=eq.someone`;
    const response = await databaseFetch(url, { method: "DELETE" });

    expect(rejected.mock.calls).toEqual([["restaurant_visits"]]);
    expect(await response.json()).toMatchObject({ code: "22P02" });
  });

  it("reports a rejection that is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Bad gateway", { status: 502 })));
    await databaseFetch(new URL(`${DATABASE}/rest/v1/menus`), { method: "POST" });
    expect(rejected).toHaveBeenCalledWith("menus");
  });

  it.each([
    ["an accepted write", 201, "/rest/v1/menus", "POST", {}],
    ["a failed read", 500, "/rest/v1/menus", undefined, {}],
    ["a row that is already there", 409, "/rest/v1/restaurant_visits", "POST", { code: "23505" }],
    ["the counters themselves", 403, "/rest/v1/rpc/increment_usage_counter", "POST", { code: "42501" }],
    ["an address outside the tables", 404, "/auth/v1/admin/users/some-id", "DELETE", {}],
  ])("does not report %s", async (_case, status, path, method, body) => {
    answer(status, body);
    await databaseFetch(`${DATABASE}${path}`, { method });
    expect(rejected).not.toHaveBeenCalled();
  });

  it("is what the API uses with Supabase configured, and the counters hear about it", async () => {
    vi.stubEnv("SUPABASE_URL", DATABASE);
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-key");
    vi.resetModules();
    const { usageCounters } = await import("./usage-counters.js");
    const { getSupabaseClient } = await import("./supabase.js");
    const { createRestaurantMenuCacheFromEnvironment } = await import("./restaurant-menu-cache.js");
    answer(400, { code: "23502" });

    // As the restaurant store does: nobody reads the error.
    await getSupabaseClient()!.from("venues").upsert({ id: "node-1" });
    await createRestaurantMenuCacheFromEnvironment().save({ id: "node-1" } as never, {} as never).catch(() => {});

    const metrics = Object.keys(usageCounters.peek()).map((key) => key.split("|")[1]);
    expect(metrics).toEqual(["db.rejected.venues", "db.rejected.restaurant_menu_cache"]);
  });
});
