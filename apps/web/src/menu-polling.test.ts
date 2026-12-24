import type { MenuDraft } from "@vegan-tools/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getMenuDraft = vi.fn<(id: string, token: string, seen?: number) => Promise<MenuDraft>>();
vi.mock("./api", () => ({ getMenuDraft: (id: string, token: string, seen?: number) => getMenuDraft(id, token, seen) }));

import { followMenuDraft } from "./menu-polling";

const menu = (status: MenuDraft["status"], dishes: number) =>
  ({ id: "m", editToken: "t", status, sections: [{ id: "s", name: "", items: Array.from({ length: dishes }, () => ({})) }] }) as unknown as MenuDraft;

describe("followMenuDraft", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    getMenuDraft.mockReset();
  });

  it("passes on the dishes as they arrive and says how many it has", async () => {
    getMenuDraft.mockResolvedValueOnce(menu("processing", 2)).mockResolvedValueOnce(menu("ready", 3));
    const progress = vi.fn();
    const finished = followMenuDraft(menu("processing", 0), () => false, progress);
    await vi.advanceTimersByTimeAsync(3_000);
    expect((await finished).status).toBe("ready");
    expect(progress).toHaveBeenCalledTimes(1);
    expect(getMenuDraft.mock.calls.map((call) => call[2])).toEqual([0, 2]);
  });

  it("gives up as failed, keeping the dishes, when the API stops answering", async () => {
    getMenuDraft.mockResolvedValueOnce(menu("processing", 2)).mockRejectedValue(new Error("offline"));
    const finished = followMenuDraft(menu("processing", 0), () => false);
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await finished;
    expect(result.status).toBe("failed");
    expect(result.sections[0]!.items).toHaveLength(2);
  });

  it("waits as long as dishes keep arriving, and 90 s without any", async () => {
    let dishes = 0;
    getMenuDraft.mockImplementation(async () => menu("processing", Math.min(80, (dishes += 1))));
    let result: MenuDraft | undefined;
    void followMenuDraft(menu("processing", 0), () => false).then((value) => { result = value; });
    await vi.advanceTimersByTimeAsync(130_000);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(result?.status).toBe("failed");
  });
});
