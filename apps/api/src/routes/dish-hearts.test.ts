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
  const visit = async (userId: string, visitDate: string, dishes: string[]) => {
    const res = await app.inject({
      method: "POST",
      url: `/v1/users/${userId}/visits`,
      headers: { authorization: makeAuthToken(userId) },
      payload: { restaurantId: "roots", restaurantName: "Roots", visitDate, rating: 4, dishesTried: dishes },
    });
    return res.json().visit.id as string;
  };
  const heart = (userId: string, visitId: string, dish: string, method: "PUT" | "DELETE" = "PUT") =>
    app.inject({
      method,
      url: `/v1/users/${userId}/visits/${visitId}/dishes/${encodeURIComponent(dish)}/heart`,
      headers: { authorization: makeAuthToken(userId) },
    });
  return { app, visit, heart };
}

describe("dish hearts (/v1/users/:userId/visits/:visitId/dishes/:dish/heart, /v1/dish-hearts)", () => {
  it("only the owner can put a heart", async () => {
    const { app, visit, heart } = await setup();
    const visitId = await visit("ana", "2026-12-01", ["Canelons"]);
    const res = await app.inject({
      method: "PUT",
      url: `/v1/users/ana/visits/${visitId}/dishes/Canelons/heart`,
      headers: { authorization: makeAuthToken("biel") },
    });
    expect(res.statusCode).toBe(403);
    expect((await heart("ana", visitId, "Canelons")).statusCode).toBe(200);
    await app.close();
  });

  it("only a dish that the visit lists can get a heart", async () => {
    const { app, visit, heart } = await setup();
    const visitId = await visit("ana", "2026-12-01", ["Canelons"]);
    expect((await heart("ana", visitId, "Paella")).statusCode).toBe(400);
    expect((await heart("ana", "00000000-0000-0000-0000-000000000000", "Canelons")).statusCode).toBe(404);
    await app.close();
  });

  it("counts one heart per person and dish of a restaurant, without saying who", async () => {
    const { app, visit, heart } = await setup();
    const first = await visit("ana", "2026-12-01", ["Canelons"]);
    const second = await visit("ana", "2026-12-08", ["Canelons"]);
    expect((await heart("ana", first, "Canelons")).statusCode).toBe(200);
    expect((await heart("ana", first, "Canelons")).statusCode).toBe(200); // again on the same visit: still one
    expect((await heart("ana", second, "Canelons")).statusCode).toBe(409); // another visit of the same restaurant

    const other = await visit("biel", "2026-12-02", ["Canelons"]);
    expect((await heart("biel", other, "Canelons")).statusCode).toBe(200);

    const counts = await app.inject({ method: "GET", url: "/v1/dish-hearts?restaurantId=roots" });
    expect(counts.json()).toEqual({ hearts: { Canelons: 2 } });
    expect(JSON.stringify(counts.json())).not.toMatch(/ana|biel/);
    await app.close();
  });

  it("takes a heart away, and a deleted visit takes its hearts with it", async () => {
    const { app, visit, heart } = await setup();
    const visitId = await visit("ana", "2026-12-01", ["Canelons"]);
    await heart("ana", visitId, "Canelons");
    expect((await heart("ana", visitId, "Canelons", "DELETE")).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/v1/dish-hearts?restaurantId=roots" })).json()).toEqual({ hearts: {} });

    await heart("ana", visitId, "Canelons");
    await app.inject({
      method: "DELETE",
      url: `/v1/users/ana/visits/${visitId}`,
      headers: { authorization: makeAuthToken("ana") },
    });
    expect((await app.inject({ method: "GET", url: "/v1/dish-hearts?restaurantId=roots" })).json()).toEqual({ hearts: {} });
    await app.close();
  });

  it("lets the user read their own hearts, and nobody else's", async () => {
    const { app, visit, heart } = await setup();
    const visitId = await visit("ana", "2026-12-01", ["Canelons"]);
    await heart("ana", visitId, "Canelons");
    const mine = await app.inject({ method: "GET", url: "/v1/users/ana/dish-hearts", headers: { authorization: makeAuthToken("ana") } });
    expect(mine.json()).toEqual({ hearts: [{ visitId, dish: "Canelons" }] });
    const theirs = await app.inject({ method: "GET", url: "/v1/users/ana/dish-hearts", headers: { authorization: makeAuthToken("biel") } });
    expect(theirs.statusCode).toBe(403);
    await app.close();
  });
});

describe("a dish taken off a visit", () => {
  it("takes its heart with it", async () => {
    const app = await buildApp({ repo: new MemoryRepository(), visitStore: new MemoryRestaurantVisitStore() });
    const save = (dishes: string[]) =>
      app.inject({
        method: "POST",
        url: "/v1/users/ana/visits",
        headers: { authorization: makeAuthToken("ana") },
        payload: { id: "11111111-1111-4111-8111-111111111111", restaurantId: "roots", restaurantName: "Roots", visitDate: "2026-12-01", rating: 4, dishesTried: dishes },
      });
    const visitId = (await save(["Canelons", "Paella"])).json().visit.id as string;
    await app.inject({ method: "PUT", url: `/v1/users/ana/visits/${visitId}/dishes/Canelons/heart`, headers: { authorization: makeAuthToken("ana") } });
    await save(["Paella"]);
    expect((await app.inject({ method: "GET", url: "/v1/dish-hearts?restaurantId=roots" })).json()).toEqual({ hearts: {} });
    await app.close();
  });
});
