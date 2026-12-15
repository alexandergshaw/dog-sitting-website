import { describe, expect, it } from "vitest";
import { datesInRange, omahaToday, publicSlots, readDayPlan, type DayPlan } from "./availability";

const today = "2026-12-15";
const shared: DayPlan = { mode: "shared", shared: { capacity: 5, booked: 2 } };
const separate: DayPlan = {
  mode: "separate",
  daycare: { capacity: 2, booked: 3 },
  boarding: { capacity: 4, booked: 1 },
};

describe("website availability", () => {
  it("publishes only remaining counts for valid dates in the current and next two Omaha months", () => {
    expect(publicSlots({
      "2026-12-14": shared,
      "2026-12-15": shared,
      "2026-12-16": separate,
      "2027-02-28": { mode: "shared", shared: { capacity: 0, booked: 0 } },
      "2027-02-29": shared,
      "2027-03-01": separate,
    }, today)).toEqual({
      "2026-12-15": { shared: 3 },
      "2026-12-16": { daycare: 0, boarding: 3 },
      "2027-02-28": { shared: 0 },
    });
  });

  it("validates real Central calendar dates and includes both ends of a range across a clock change", () => {
    expect(omahaToday(new Date("2026-12-16T04:00:00Z"))).toBe(today);
    expect(datesInRange("2027-03-13", "2027-03-15", today)).toEqual(["2027-03-13", "2027-03-14", "2027-03-15"]);
    expect(datesInRange("2027-02-29", "2027-02-29", today)).toEqual([]);
    expect(datesInRange("2026-12-14", "2026-12-16", today)).toEqual([]);
    expect(datesInRange("2026-12-16", "2026-12-15", today)).toEqual([]);
    expect(datesInRange(today, "2028-12-16", today)).toEqual([]);
  });

  it("requires explicit whole numbers and preserves closed or overbooked dates", () => {
    const form = new FormData();
    form.set("mode", "shared");
    form.set("sharedCapacity", "0");
    form.set("sharedBooked", "1");
    expect(readDayPlan(form)).toEqual({ mode: "shared", shared: { capacity: 0, booked: 1 } });
    for (const invalid of ["", "1.5", "-1", "101", "1e2"]) {
      form.set("sharedCapacity", invalid);
      expect(readDayPlan(form)).toBeNull();
    }
  });
});
