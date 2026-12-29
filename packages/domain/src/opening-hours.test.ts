import { describe, expect, it } from "vitest";
import { FEATURED_RESTAURANTS } from "./featured-restaurants.js";
import { evaluateOpeningHours, normalizeOpeningHours } from "./opening-hours.js";

describe("evaluateOpeningHours", () => {
  it("handles 24/7 and simple open/closed strings", () => {
    expect(evaluateOpeningHours("24/7")).toBe(true);
    expect(evaluateOpeningHours("open")).toBe(true);
    expect(evaluateOpeningHours("closed")).toBe(false);
    expect(evaluateOpeningHours("off")).toBe(false);
    expect(evaluateOpeningHours("")).toBeUndefined();
    expect(evaluateOpeningHours(undefined)).toBeUndefined();
  });

  it("correctly evaluates daytime intervals on matching day and afternoon break", () => {
    // Wednesday 13:30 (Day 3 - Lunch time)
    const wednesdayLunch = new Date("2026-08-26T13:30:00");
    expect(evaluateOpeningHours("Mo-Fr 12:00-16:00, 20:00-23:30", wednesdayLunch)).toBe(true);

    // Wednesday 18:10 (Afternoon break between lunch and dinner in Spain/Catalonia)
    const wednesdayAfternoonBreak = new Date("2026-08-26T18:10:00");
    expect(evaluateOpeningHours("Mo-Fr 13:00-16:00, 20:00-23:30", wednesdayAfternoonBreak)).toBe(false);

    // Wednesday 21:00 (Dinner time)
    const wednesdayDinner = new Date("2026-08-26T21:00:00");
    expect(evaluateOpeningHours("Mo-Fr 13:00-16:00, 20:00-23:30", wednesdayDinner)).toBe(true);

    // Sunday (Day 0) when only Mo-Fr open -> should be closed (false)
    const sundayLunch = new Date("2026-08-30T13:30:00");
    expect(evaluateOpeningHours("Mo-Fr 12:00-16:00, 20:00-23:30", sundayLunch)).toBe(false);
  });

  it("handles Catalan and Spanish day names and ranges", () => {
    // Wednesday 14:00 (Catalan: Dimecres, Dl-Dv)
    const wednesdayLunch = new Date("2026-08-26T14:00:00");
    expect(evaluateOpeningHours("Dl-Dv 13:00-16:00, 20:00-23:30", wednesdayLunch)).toBe(true);

    // Sunday 14:00 (Spanish: Domingo, Lun-Dom)
    const sundayLunch = new Date("2026-08-30T14:00:00");
    expect(evaluateOpeningHours("Lun-Dom 12:00-23:30", sundayLunch)).toBe(true);
  });

  it("handles Daily, Everyday and 12h AM/PM formats", () => {
    // Saturday 15:00 (3:00 PM)
    const saturdayAfternoon = new Date("2026-08-29T15:00:00");
    expect(evaluateOpeningHours("Daily 11:30 AM - 11:00 PM", saturdayAfternoon)).toBe(true);

    // Saturday 23:30 (11:30 PM - after close)
    const saturdayNight = new Date("2026-08-29T23:30:00");
    expect(evaluateOpeningHours("Daily 11:30 AM - 11:00 PM", saturdayNight)).toBe(false);
  });

  it("handles overnight hours that cross midnight", () => {
    // Friday night 23:00 (Day 5)
    const fridayNight = new Date("2026-08-28T23:00:00");
    const overnightSchedule = "Fr-Sa 20:00-02:00";
    expect(evaluateOpeningHours(overnightSchedule, fridayNight)).toBe(true);

    // Saturday early morning 01:30 (technically Saturday Day 6, from Friday shift)
    const saturdayEarlyMorning = new Date("2026-08-29T01:30:00");
    expect(evaluateOpeningHours(overnightSchedule, saturdayEarlyMorning)).toBe(true);

    // Saturday early morning 04:00 (after close)
    const saturdayLateNight = new Date("2026-08-29T04:00:00");
    expect(evaluateOpeningHours(overnightSchedule, saturdayLateNight)).toBe(false);
  });
});

describe("normalizeOpeningHours", () => {
  it.each([
    // The same week, however it is written.
    ["Mo-Fr 13.00-16.00", "Mo-Fr 13:00-16:00"],
    ["De dilluns a divendres de 13 h a 16 h", "Mo-Fr 13:00-16:00"],
    ["L-V 13:00-16:00 y 20:00-23:30", "Mo-Fr 13:00-16:00, 20:00-23:30"],
    ["Mon–Fri: 1pm – 4pm", "Mo-Fr 13:00-16:00"],
    ["Monday,Tuesday 12:00:00-16:00:00", "Mo-Tu 12:00-16:00"],
    ["Cada dia: 12:30–16:30, 20:00–23:30", "Mo-Su 12:30-16:30, 20:00-23:30"],
    ["Dies feiners 9:00-14:00; caps de setmana tancat", "Mo-Fr 09:00-14:00; Sa-Su off"],
    ["Tancat dilluns i dimarts; Dc-Dg 13:00-16:00", "Mo-Tu off; We-Su 13:00-16:00"],
    ["Mo-Sun 12:30-23:00", "Mo-Su 12:30-23:00"],
    ["24/7", "24/7"],
    ["Mo-Su 00:00-24:00", "24/7"],
    // Different hours each day, several times a day and past midnight.
    [
      "Mo off; Tu 12:00-16:00; We,Th 12:00-16:00, 19:30-23:30; Fr 08:00-11:00, 13:00-16:00, 20:00-02:00; Sa 20:00-26:00; Su 10:00-00:00; PH off",
      "Mo off; Tu 12:00-16:00; We-Th 12:00-16:00, 19:30-23:30; Fr 08:00-11:00, 13:00-16:00, 20:00-02:00; Sa 20:00-02:00; Su 10:00-24:00; PH off",
    ],
    ["Tu 18:00-01:00, We 18:00-01:00, Sa 13:00-17:00, Sa 18:30-02:00; Mo off", "Mo off; Tu-We 18:00-01:00; Sa 13:00-17:00, 18:30-02:00"],
    // A later rule replaces the day, unless it is another opening of the same day.
    ["Mo-Su 10:00-20:00; Su 11:00-15:00", "Mo-Sa 10:00-20:00; Su 11:00-15:00"],
    ["Mo-Th 13:00-16:00; Mo-Th 19:00-23:00", "Mo-Th 13:00-16:00, 19:00-23:00"],
  ])("reads %s", (written, expected) => {
    expect(normalizeOpeningHours(written)).toBe(expected);
    expect(normalizeOpeningHours(expected)).toBe(expected);
  });

  it.each([
    "", "patata", "Només amb reserva", "Mo-Fr", "Mo-Fr 13-16", "Mo-Fr 13:00", "Mo-Fr 13:00-16:00 Reserva ara",
    "Mo-Fr 11:30 - 10:30 PM", "Mo-Fr 12:00-16:00; 20:00-23:00", "Mo-Su 00:00-00:00", "Mo 25:00-26:00", "Mo 12:75-13:00",
    "Mar-Oct Mo-Su 10:00-20:00", "Jan-Mar 10:00-20:00", "Mo-Fr 12:00+", "Su[1] 10:00-14:00", "Mo-Fr sunrise-sunset",
    "M-F 10:00-20:00", "Mo 12:00-16:00, 15:00-18:00", "Mo-Fr 10:00-14:00 || \"amb cita\"", "tancat dilluns 12:00-16:00",
  ])("does not guess %j", (written) => {
    expect(normalizeOpeningHours(written)).toBeUndefined();
    expect(evaluateOpeningHours(written)).toBeUndefined();
  });

  it("understands every curated place", () => {
    const hours = FEATURED_RESTAURANTS.flatMap((place) => place.openingHours ?? []);
    expect(hours.length).toBeGreaterThan(50);
    expect(hours.filter((text) => !normalizeOpeningHours(text))).toEqual([]);
  });
});

describe("what used to be shown as closed", () => {
  const tuesdayLunch = new Date("2027-01-19T14:00:00");

  it.each(["Mo-Fr 13.00-16.00", "Mo-Fr 13h-16h", "Mo 12:00-16:00, Tu 12:00-16:00"])("is open with %s", (written) => {
    expect(evaluateOpeningHours(written, tuesdayLunch)).toBe(true);
  });

  it("says nothing when only a part is understood", () => {
    expect(evaluateOpeningHours("Mo 12:00-16:00; Tu a partir de les 12", tuesdayLunch)).toBeUndefined();
  });

  it("closes between two openings, and on the day that is off", () => {
    const hours = "Tu 13:00-16:00, 20:00-23:30; We off; Mo 20:00-02:00";
    expect(evaluateOpeningHours(hours, new Date("2027-01-19T01:30:00"))).toBe(true);
    expect(evaluateOpeningHours(hours, new Date("2027-01-19T18:00:00"))).toBe(false);
    expect(evaluateOpeningHours(hours, new Date("2027-01-19T21:00:00"))).toBe(true);
    expect(evaluateOpeningHours(hours, new Date("2027-01-20T13:30:00"))).toBe(false);
  });
});
