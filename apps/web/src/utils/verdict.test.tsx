// @vitest-environment jsdom
import type { DietVerdict } from "@vegan-tools/domain";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerdictBadge } from "../components/VerdictBadge";
import { setLanguage } from "../i18n";
import { Announcer, useAnnouncement } from "./announce";
import { verdictLabel } from "./verdict";

const VERDICTS: DietVerdict[] = ["vegan", "probably_vegan", "vegetarian", "probably_vegetarian", "non_vegetarian", "unknown"];

function Announce({ text }: { text?: string }) {
  useAnnouncement(text);
  return null;
}

describe("what a screen reader is told about a verdict", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("uses the same words as the badge on screen", () => {
    for (const language of ["en", "ca"] as const) {
      setLanguage(language);
      for (const context of ["diet", "general"] as const) {
        for (const verdict of VERDICTS) {
          const { container, unmount } = render(<VerdictBadge verdict={verdict} context={context} />);
          expect(verdictLabel(verdict, context)).toBe(container.textContent);
          unmount();
        }
      }
    }
  });

  it("writes to a live region that was already on the page", () => {
    vi.useFakeTimers();
    const { getByRole, rerender } = render(<><Announcer /><Announce /></>);
    const region = getByRole("status");
    expect(region.textContent).toBe("");

    rerender(<><Announcer /><Announce text="Oat drink. Vegan" /></>);
    act(() => void vi.advanceTimersByTime(200));
    expect(region.textContent).toBe("Oat drink. Vegan");
  });
});
