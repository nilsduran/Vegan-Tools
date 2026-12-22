import { describe, expect, it } from "vitest";
import { formatOpeningHours } from "./openingHours";

describe("formatOpeningHours", () => {
  it("reads every day in Catalan and English", () => {
    expect(formatOpeningHours("Mo-Su 12:30-16:30, 20:00-23:30", "ca")).toEqual([
      "Cada dia: 12:30–16:30, 20:00–23:30",
    ]);
    expect(formatOpeningHours("Mo-Su 12:30-16:30, 20:00-23:30", "en")).toEqual([
      "Every day: 12:30–16:30, 20:00–23:30",
    ]);
  });

  it("puts each rule on its own line, with day ranges and closed days", () => {
    expect(formatOpeningHours("Tu-Th 12:30-16:00; Fr,Sa 20:00-23:00; Mo off; PH off", "ca")).toEqual([
      "Dt.–dj.: 12:30–16:00",
      "Dv., ds.: 20:00–23:00",
      "Dl.: tancat",
      "Festius: tancat",
    ]);
  });

  it("treats times without days as every day", () => {
    expect(formatOpeningHours("12:00-22:00", "en")).toEqual(["Every day: 12:00–22:00"]);
  });

  it("leaves text it does not understand as it is", () => {
    expect(formatOpeningHours("Només amb reserva", "ca")).toEqual(["Només amb reserva"]);
  });
});
