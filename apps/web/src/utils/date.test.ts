import { expect, it } from "vitest";
import { formatDay, formatShortDate } from "./date";

it("writes a short date in each language", () => {
  const date = new Date(2026, 11, 13);
  expect(formatShortDate(date, "ca")).toBe("13 des. 2026");
  expect(formatShortDate(date, "en")).toBe("Dec 13, 2026");
});

it("writes the day of a visit as it was written, without the year if it is this one", () => {
  const year = new Date().getFullYear();
  expect(formatDay(`${year}-01-15`, "ca")).toMatch(/^15 gen\.?$/);
  expect(formatDay(`${year}-01-15`, "en")).toBe("Jan 15");
  expect(formatDay("2020-01-01", "en")).toBe("Jan 1, 2020");
});
