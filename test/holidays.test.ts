import { describe, expect, it } from "vitest";
import { HOLIDAYS, holidayBetween, holidayDates, holidayIn, holidaySentences, landOf, nextDates } from "../src/holidays.js";

describe("holidays", () => {
  it("knows the dates of 2027 in Bayern", () => {
    expect(holidayDates("ostern", "BY", 2027)).toEqual(["2027-03-28", "2027-03-29"]);
    expect(holidayDates("pfingsten", "BY", 2027)).toEqual(["2027-05-16", "2027-05-17"]);
    expect(holidayDates("weihnachten", "BY", 2027)).toEqual(["2027-12-25", "2027-12-26"]);
    expect(holidayDates("fronleichnam", "BY", 2027)).toEqual(["2027-05-27"]);
    expect(holidayDates("advent", "BY", 2027)).toEqual(["2027-11-28"]);
    expect(holidayDates("muttertag", "BY", 2027)).toEqual(["2027-05-09"]);
    expect(holidayDates("vatertag", "BY", 2027)).toEqual(["2027-05-06"]);
  });

  it("works the Advent out right when Christmas Eve is a Sunday", () => {
    expect(holidayDates("advent", "BY", 2028)).toEqual(["2028-12-03"]);
    expect(holidayDates("advent", "BY", 2023)).toEqual(["2023-12-03"]);
  });

  it("puts Fasching on Rosenmontag only in the Rhineland", () => {
    expect(holidayDates("fasching", "NW", 2027)).toEqual(["2027-02-08"]);
    expect(holidayDates("fasching", "BY", 2027)).toEqual(["2027-02-09"]);
  });

  it("leaves out what is no holiday in a Land", () => {
    expect(holidayDates("busstag", "BY", 2027)).toEqual([]);
    expect(holidayDates("busstag", "SN", 2027)).toEqual(["2027-11-17"]);
    expect(holidayIn("kindertag", "BY", 2027)).toBe(false);
    expect(holidayIn("kindertag", "TH", 2027)).toBe(true);
    expect(holidayIn("frauentag", "MV", 2022)).toBe(true); // 2023 onwards
    expect(holidayDates("frauentag", "MV", 2022)).toEqual([]);
  });

  it("finds every day inside a window, across a new year", () => {
    expect(holidayBetween("weihnachten", "BE", "2026-12-26", "2027-12-25")).toEqual(["2026-12-26", "2027-12-25"]);
    expect(holidayBetween("neujahr", "BE", "2026-12-01", "2027-01-31")).toEqual(["2027-01-01"]);
  });

  it("says when a holiday comes next", () => {
    expect(nextDates("weihnachten", "BY", "2026-12-13")).toEqual(["2026-12-25", "2026-12-26"]);
    expect(nextDates("weihnachten", "BY", "2026-12-26")).toEqual(["2026-12-26"]);
    expect(nextDates("neujahr", "BY", "2026-12-13")).toEqual(["2027-01-01"]);
    expect(nextDates("busstag", "BY", "2026-12-13")).toEqual([]);
  });

  it("recognises a Land only by its exact name", () => {
    expect(landOf("Bayern, Deutschland")).toBe("BY");
    expect(landOf("Nordrhein-Westfalen, Deutschland")).toBe("NW");
    expect(landOf("Tirol, Österreich")).toBeUndefined();
    expect(landOf("Deutschland")).toBeUndefined();
    expect(landOf(undefined)).toBeUndefined();
  });

  it("has one sentence per row and no numbers in any", () => {
    expect(new Set(HOLIDAYS.map(holiday => holiday.id)).size).toBe(HOLIDAYS.length);
    for (const sentence of holidaySentences()) expect(sentence).not.toMatch(/\d|erste/i);
  });
});
