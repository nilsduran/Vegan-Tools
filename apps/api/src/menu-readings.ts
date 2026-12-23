/**
 * @file menu-readings.ts
 * @description The menus being read right now, with the dishes found so far. In memory only:
 * a half-read menu is never saved, and a restarted API has lost the reading anyway.
 */

import type { MenuDraft } from "@vegan-tools/domain";

/** What can be told about a menu before it is ready. */
export type MenuProgress = Partial<
  Pick<MenuDraft, "stage" | "sections" | "restaurantName" | "sourceUrl" | "sourceLabel" | "sourceFiles">
>;

interface Reading {
  progress: MenuProgress;
  finished: boolean;
  /** People waiting for news. */
  waiting: Set<() => void>;
}

const countDishes = (progress: MenuProgress) =>
  (progress.sections ?? []).reduce((total, section) => total + section.items.length, 0);

export class MenuReadings {
  private readonly readings = new Map<string, Reading>();

  start(id: string, progress: MenuProgress): void {
    this.readings.set(id, { progress, finished: false, waiting: new Set() });
  }

  /** Ignored once the reading is over: an answer that comes too late changes nothing. */
  update(id: string, progress: MenuProgress): void {
    const reading = this.readings.get(id);
    if (!reading) return;
    reading.progress = { ...reading.progress, ...progress };
    this.wake(reading);
  }

  get(id: string): MenuProgress | undefined {
    return this.readings.get(id)?.progress;
  }

  /** The reading is over when `work` is, whether it went well or not. */
  track(id: string, work: Promise<void>): void {
    void work.catch(() => {}).finally(() => {
      const reading = this.readings.get(id);
      if (!reading) return;
      this.readings.delete(id);
      reading.finished = true;
      this.wake(reading);
    });
  }

  /** Waits until the menu is finished or has more than `seen` dishes, `ms` at most. */
  async news(id: string, seen: number, ms: number): Promise<void> {
    const reading = this.readings.get(id);
    if (!reading) return;
    const isNews = () => reading.finished || countDishes(reading.progress) > seen;
    if (isNews()) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        reading.waiting.delete(check);
        resolve();
      };
      const check = () => {
        if (isNews()) done();
      };
      const timer = setTimeout(done, ms);
      reading.waiting.add(check);
    });
  }

  private wake(reading: Reading): void {
    for (const check of [...reading.waiting]) check();
  }
}
