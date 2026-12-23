// @vitest-environment jsdom
import type { RestaurantVisitLog } from "@vegan-tools/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteVisitLog, getDiaryLogs, saveVisitLog, syncUserDiaryFromCloud } from "./diary";

/** The account's diary, as the API keeps it. `offline` makes every request fail. */
const account = vi.hoisted(() => ({ visits: new Map<string, RestaurantVisitLog>(), offline: false }));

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
    fetchUserTop4: async () => [],
    saveUserTop4Api: async () => [],
  };
});

const USER = "user-1";
const TOKEN = "token";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const visit = { userId: USER, restaurantId: "node-1", restaurantName: "Roots", rating: 4.5, visitDate: "2026-12-20" };
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("diary sync with the account", () => {
  beforeEach(() => {
    localStorage.clear();
    account.visits.clear();
    account.offline = false;
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("creates entries with an id the database accepts", async () => {
    const saved = saveVisitLog(visit, TOKEN);
    await settle();
    expect(saved.id).toMatch(UUID);
    expect([...account.visits.keys()]).toEqual([saved.id]);
  });

  it("sends an entry made while the API did not answer the next time the diary opens", async () => {
    account.offline = true;
    const saved = saveVisitLog(visit, TOKEN);
    await settle();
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
    const saved = saveVisitLog(visit, TOKEN);
    await settle();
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

    saveVisitLog({ ...visit, notes: "Molt bo" }, TOKEN);
    await settle();
    await syncUserDiaryFromCloud(USER, TOKEN);

    expect(getDiaryLogs(USER)).toMatchObject([{ id: other.id, notes: "Molt bo" }]);
  });

  it("keeps the tags and photos, which only live on the device", async () => {
    saveVisitLog({ ...visit, tags: ["terrassa"], photos: ["data:image/webp;base64,AA"] }, TOKEN);
    await settle();
    await syncUserDiaryFromCloud(USER, TOKEN);
    expect(getDiaryLogs(USER)).toMatchObject([
      { tags: ["terrassa"], photos: ["data:image/webp;base64,AA"], updatedAt: "2099-01-01T00:00:00.000Z" },
    ]);
  });
});
