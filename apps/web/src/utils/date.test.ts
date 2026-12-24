import { expect, it } from "vitest";
import { formatShortDate } from "./date";

it("writes a short date in each language", () => {
  const date = new Date(2026, 11, 13);
  expect(formatShortDate(date, "ca")).toBe("13 des. 2026");
  expect(formatShortDate(date, "en")).toBe("Dec 13, 2026");
});
