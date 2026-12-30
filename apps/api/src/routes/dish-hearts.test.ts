import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { MemoryRestaurantVisitStore } from "../restaurant-visit-store.js";
import { MemoryRepository } from "../store.js";

function makeAuthToken(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: userId, email: `${userId}@example.com` })).toString("base64url");
  return `Bearer ${header}.${payload}.mock-sig`;
}

async function setup() {
  const app = await buildApp({ repo: new MemoryRepository(), visitStore: new MemoryRestaurantVisitStore() });
  const heart = (userId: string, dish: string, method: "PUT" | "DELETE" = "PUT", as = userId) =>
    app.inject({
      method,
      url: `/v1/users/${userId}/dish-hearts?restaurantId=roots&dish=${encodeURIComponent(dish)}`,
      headers: { authorization: makeAuthToken(as) },
    });
  const counts = async () => (await app.inject({ method: "GET", url: "/v1/dish-hearts?restaurantId=roots" })).json();
  const mine = (userId: string, as = userId) =>
    app.inject({ method: "GET", url: `/v1/users/${userId}/dish-hearts`, headers: { authorization: makeAuthToken(as) } });
  return { app, heart, counts, mine };
}

describe("dish hearts", () => {
  it("needs no visit, and only the person can put their own", async () => {
    const { app, heart, counts } = await setup();
    expect((await heart("ana", "Canelons", "PUT", "biel")).statusCode).toBe(403);
    expect((await heart("ana", "Canelons")).statusCode).toBe(200);
    expect(await counts()).toEqual({ hearts: { Canelons: 1 } });
    await app.close();
  });

  it("counts one per person and dish, without saying who", async () => {
    const { app, heart, counts } = await setup();
    await heart("ana", "Canelons");
    await heart("ana", "Canelons");
    await heart("biel", "Canelons");
    expect(await counts()).toEqual({ hearts: { Canelons: 2 } });
    await heart("ana", "Canelons", "DELETE");
    expect(await counts()).toEqual({ hearts: { Canelons: 1 } });
    await app.close();
  });

  it("rejects a dish without a name", async () => {
    const { app, heart } = await setup();
    expect((await heart("ana", " ")).statusCode).toBe(400);
    await app.close();
  });

  it("lets the person read their own hearts, and nobody else's", async () => {
    const { app, heart, mine } = await setup();
    await heart("ana", "Canelons");
    expect((await mine("ana")).json()).toEqual({ hearts: [{ restaurantId: "roots", dish: "Canelons" }] });
    expect((await mine("ana", "biel")).statusCode).toBe(403);
    await app.close();
  });
});
