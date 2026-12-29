import { describe, expect, it } from "vitest";
import { normalizeOpeningHours } from "@vegan-tools/domain";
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

  it("shows a different week each day, with several openings, in both languages", () => {
    const hours = "Mo off; Tu 12:00-16:00; We-Th 12:00-16:00, 19:30-23:30; Fr-Sa 08:00-11:00, 13:00-16:00, 20:00-02:00; Su 10:00-24:00";
    expect(formatOpeningHours(hours, "ca")).toEqual([
      "Dl.: tancat",
      "Dt.: 12:00–16:00",
      "Dc.–dj.: 12:00–16:00, 19:30–23:30",
      "Dv.–ds.: 08:00–11:00, 13:00–16:00, 20:00–02:00",
      "Dg.: 10:00–24:00",
    ]);
    expect(formatOpeningHours(hours, "en")).toEqual([
      "Mon: closed",
      "Tue: 12:00–16:00",
      "Wed–Thu: 12:00–16:00, 19:30–23:30",
      "Fri–Sat: 08:00–11:00, 13:00–16:00, 20:00–02:00",
      "Sun: 10:00–24:00",
    ]);
  });

  it("reads what was saved before there was one format", () => {
    expect(formatOpeningHours("Mo-Sun 12:30-23:00", "ca")).toEqual(["Cada dia: 12:30–23:00"]);
    expect(formatOpeningHours("Mo-Sun 12:30-23:00", "en")).toEqual(["Every day: 12:30–23:00"]);
  });

  it("translates what was written in another language", () => {
    expect(formatOpeningHours("De lunes a viernes 1pm-4pm; domingo cerrado", "ca")).toEqual(["Dl.–dv.: 13:00–16:00", "Dg.: tancat"]);
    expect(formatOpeningHours("Dl-Dv 13:00-16:00; Dg tancat", "en")).toEqual(["Mon–Fri: 13:00–16:00", "Sun: closed"]);
  });

  it.each(["ca", "en"] as const)("can be read again as it is shown in %s", (language) => {
    const hours = "Mo-Tu,Th 12:00-16:00, 20:00-23:30; We off; Fr-Su 20:00-02:00; PH off";
    expect(normalizeOpeningHours(formatOpeningHours(hours, language).join("; "))).toBe(hours);
    expect(normalizeOpeningHours(formatOpeningHours("Mo-Su 12:00-16:00", language).join("; "))).toBe("Mo-Su 12:00-16:00");
  });
});
