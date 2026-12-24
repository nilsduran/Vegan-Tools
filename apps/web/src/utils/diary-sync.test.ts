// @vitest-environment jsdom
import type { CreateReviewRequest, RestaurantCandidate, RestaurantReview, RestaurantVisitLog } from "@vegan-tools/domain";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteVisitLog, getDiaryLogs, saveVisitLog, sendVisit, syncUserDiaryFromCloud, useUserTop4 } from "./diary";

/** What the API keeps. `offline` makes every request fail, and `reviewsFail` only the reviews. */
const account = vi.hoisted(() => ({
  visits: new Map<string, RestaurantVisitLog>(),
  reviews: new Map<string, CreateReviewRequest & Partial<RestaurantReview>>(),
  top4: [] as RestaurantCandidate[],
  offline: false,
  reviewsFail: false,
}));

vi.mock("../api", () => {
  const answer = async <T,>(value: () => T): Promise<T> => {
    if (account.offline) throw new Error("offline");
    return value();
  };
  return {
    fetchUserVisits: () => answer(() => [...account.visits.values()]).catch(() => []),
    saveUserVisitApi: (visit: RestaurantVisitLog) =>
      answer(() => {
        const sameDay = [...account.visits.values()].find(
          (v) => v.visitDate && v.visitDate === visit.visitDate && v.restaurantId === visit.restaurantId,
        );
        // The database has no tags or photos, and writes its own date.
        const { tags: _tags, photos: _photos, ...row } = visit;
        const saved = { ...row, id: sameDay?.id ?? visit.id, tags: [], updatedAt: "2099-01-01T00:00:00.000Z" };
        account.visits.set(saved.id, saved as RestaurantVisitLog);
        return saved;
      }),
    deleteUserVisitApi: (id: string) => answer(() => account.visits.delete(id)),
    submitRestaurantReview: (restaurantId: string, review: CreateReviewRequest) =>
      answer(() => {
        if (account.reviewsFail) throw new Error("Failed to save review.");
        account.reviews.set(restaurantId, review);
      }),
    getUserReviews: () => answer(() => [...account.reviews].map(([restaurantId, review]) => ({ ...review, restaurantId }))),
    fetchUserTop4: () => answer(() => account.top4).catch(() => []),
    saveUserTop4Api: (_userId: string, restaurants: RestaurantCandidate[]) =>
      answer(() => (account.top4 = restaurants)),
  };
});

const USER = "user-1";
const TOKEN = "token";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const visit = { userId: USER, restaurantId: "node-1", restaurantName: "Roots", rating: 4.5, visitDate: "2026-12-20" };
const review = { leavesScore: 4.5, comment: "Molt bo", userName: "nils" };
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("diary sync with the account", () => {
  beforeEach(() => {
    localStorage.clear();
    account.visits.clear();
    account.reviews.clear();
    account.top4 = [];
    account.offline = false;
    account.reviewsFail = false;
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("creates entries with an id the database accepts", async () => {
    const saved = saveVisitLog(visit);
    expect(await sendVisit(saved, TOKEN)).toBe(true);
    expect(saved.id).toMatch(UUID);
    expect([...account.visits.keys()]).toEqual([saved.id]);
  });

  it("sends an entry made while the API did not answer the next time the diary opens", async () => {
    account.offline = true;
    const saved = saveVisitLog(visit);
    expect(await sendVisit(saved, TOKEN)).toBe(false);
    expect(account.visits.size).toBe(0);

    account.offline = false;
    await syncUserDiaryFromCloud(USER, TOKEN);
    expect([...account.visits.keys()]).toEqual([saved.id]);
  });

  it("recovers entries with the old ids, which the account never got", async () => {
    const old = { ...visit, id: "visit_1734900000000_ab12c", createdAt: "2026-10-01", updatedAt: "2026-10-01" };
    localStorage.setItem(`vegan_tools_diary_${USER}_v1`, JSON.stringify([old]));

    const [shown] = getDiaryLogs(USER);
    expect(shown).toMatchObject({ id: expect.stringMatching(UUID), restaurantName: "Roots" });
    expect(getDiaryLogs(USER)[0]!.id).toBe(shown!.id);

    await syncUserDiaryFromCloud(USER, TOKEN);
    expect([...account.visits.keys()]).toEqual([shown!.id]);
    expect(getDiaryLogs(USER)).toHaveLength(1);
  });

  it("does not bring back an entry deleted while the API did not answer", async () => {
    const saved = saveVisitLog(visit);
    await sendVisit(saved, TOKEN);
    account.offline = true;
    deleteVisitLog(saved.id, USER, TOKEN);
    await settle();

    account.offline = false;
    await syncUserDiaryFromCloud(USER, TOKEN);
    expect(getDiaryLogs(USER)).toEqual([]);
    expect(account.visits.size).toBe(0);
  });

  it("shows one entry when the same place and day was logged on two devices", async () => {
    const other = { ...visit, id: "11111111-1111-4111-8111-111111111111", createdAt: "2026-12-20", updatedAt: "2026-12-20" };
    account.visits.set(other.id, other as RestaurantVisitLog);

    await sendVisit(saveVisitLog({ ...visit, notes: "Molt bo" }), TOKEN);
    await syncUserDiaryFromCloud(USER, TOKEN);

    expect(getDiaryLogs(USER)).toMatchObject([{ id: other.id, notes: "Molt bo" }]);
  });

  it("keeps the tags and photos, which only live on the device", async () => {
    const photos = ["data:image/webp;base64,AA"];
    await sendVisit(saveVisitLog({ ...visit, tags: ["terrassa"], photos, review }), TOKEN);
    await syncUserDiaryFromCloud(USER, TOKEN);
    expect(account.reviews.get("node-1")).not.toHaveProperty("photos");
    expect(getDiaryLogs(USER)).toMatchObject([
      { tags: ["terrassa"], photos: ["data:image/webp;base64,AA"], updatedAt: "2099-01-01T00:00:00.000Z" },
    ]);
  });

  it("publishes the review the next time the diary opens when it could not be published", async () => {
    account.reviewsFail = true;
    const saved = saveVisitLog({ ...visit, review });
    expect(await sendVisit(saved, TOKEN)).toBe(false);

    account.reviewsFail = false;
    await syncUserDiaryFromCloud(USER, TOKEN);
    expect(account.reviews.get("node-1")).toMatchObject(review);
    expect(account.visits.size).toBe(1);

    // Published once: a later change of the visit does not send it again.
    account.reviews.clear();
    await sendVisit(saveVisitLog({ ...visit, dishesTried: ["Bol"] }), TOKEN);
    expect(account.reviews.size).toBe(0);
  });

  it("does not replace a review written later on another device", async () => {
    account.offline = true;
    await sendVisit(saveVisitLog({ ...visit, review }), TOKEN);

    account.offline = false;
    account.reviews.set("node-1", { ...review, comment: "Ha canviat", updatedAt: "2099-01-01T00:00:00.000Z" });
    await syncUserDiaryFromCloud(USER, TOKEN);
    expect(account.reviews.get("node-1")!.comment).toBe("Ha canviat");
    expect(account.visits.size).toBe(1);
  });

  it("keeps a pending review when the same visit is changed without rating it", async () => {
    account.offline = true;
    await sendVisit(saveVisitLog({ ...visit, review }), TOKEN);
    saveVisitLog({ ...visit, rating: 3, notes: "Amb la família" });

    account.offline = false;
    await syncUserDiaryFromCloud(USER, TOKEN);
    expect(account.reviews.get("node-1")).toMatchObject(review);
  });

  it("does not publish the review of a visit deleted before it was sent", async () => {
    account.offline = true;
    const saved = saveVisitLog({ ...visit, review });
    await sendVisit(saved, TOKEN);
    deleteVisitLog(saved.id, USER, TOKEN);
    await settle();

    account.offline = false;
    await syncUserDiaryFromCloud(USER, TOKEN);
    expect(account.reviews.size).toBe(0);
  });

  it("keeps a visit without a rating out of the reviews", async () => {
    expect(await sendVisit(saveVisitLog(visit), TOKEN)).toBe(true);
    expect(account.reviews.size).toBe(0);
  });
});

describe("Top 4 sync with the account", () => {
  const place = (id: string): RestaurantCandidate => ({
    id,
    name: id,
    address: "Barcelona",
    latitude: 41.4,
    longitude: 2.2,
    mapUrl: "https://openstreetmap.org",
    provider: "curated",
  });

  beforeEach(() => {
    localStorage.clear();
    account.top4 = [place("old")];
    account.offline = false;
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("keeps a change that did not reach the account, and sends it the next time", async () => {
    const first = renderHook(() => useUserTop4(USER, TOKEN));
    await waitFor(() => expect(first.result.current.top4).toEqual(["old"]));

    account.offline = true;
    await act(async () => first.result.current.updateTop4(["new"], [place("new")]));
    first.unmount();

    account.offline = false;
    const second = renderHook(() => useUserTop4(USER, TOKEN));
    await waitFor(() => expect(account.top4.map((r) => r.id)).toEqual(["new"]));
    await act(settle);
    expect(second.result.current.top4).toEqual(["new"]);
  });
});
