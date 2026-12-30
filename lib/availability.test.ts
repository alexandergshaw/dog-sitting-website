import { describe, expect, it } from "vitest";
import { datesInRange, monthAvailabilityRange, nextOpenStay, omahaToday, publicSlots, readDayPlan, stayLength, stayOpening, unavailableBookingDays, validDaycareVisits, type DayPlan } from "./availability";

const today = "2026-12-15";
const shared: DayPlan = { mode: "shared", shared: { capacity: 5, booked: 2 } };
const separate: DayPlan = {
  mode: "separate",
  daycare: { capacity: 2, booked: 3 },
  boarding: { capacity: 4, booked: 1 },
};

describe("website availability", () => {
  it("validates and checks only the selected days of a fixed weekly daycare series", () => {
    const visits = ["2026-12-16", "2026-12-18", "2026-12-23"];
    const stay = { service: "daycare", first: visits[0], last: visits[2], visits } as const;
    expect(stayLength(stay, today)).toBe(3);
    expect(stayLength({ ...stay, service: "boarding" }, today)).toBeNull();
    expect(validDaycareVisits(["2026-12-16", "2027-02-28"], today)).toBe(true);
    expect(validDaycareVisits(["2026-12-16", "2026-12-16"], today)).toBe(false);
    expect(unavailableBookingDays(stay, today, {
      "2026-12-16": { shared: 2 }, "2026-12-17": { shared: 0 }, "2026-12-18": { daycare: 0 }, "2026-12-23": { daycare: 2 },
    })).toEqual([{ date: "2026-12-18", reason: "full" }]);
  });

  it("checks every day of a boarding stay and suggests a later range of the same length", () => {
    const stay = { service: "boarding", first: "2026-12-15", last: "2026-12-17" } as const;
    const slots = {
      "2026-12-15": { shared: 1 }, "2026-12-16": { daycare: 2 },
      "2026-12-17": { shared: 1 }, "2026-12-18": { boarding: 1 }, "2026-12-19": { shared: 1 },
    };
    expect(stayLength(stay, today)).toBe(2);
    expect(stayLength({ ...stay, service: "daycare", last: stay.first }, today)).toBe(1);
    expect(stayLength({ ...stay, last: stay.first }, today)).toBeNull();
    expect(stayOpening(stay, today, slots)).toEqual({ date: "2026-12-16", reason: "unknown" });
    expect(stayOpening(stay, today, { ...slots, "2026-12-16": { shared: 1 }, "2026-12-17": { shared: 0 } }))
      .toEqual({ date: "2026-12-17", reason: "full" });
    expect(nextOpenStay(stay, today, slots)).toEqual({ service: "boarding", first: "2026-12-17", last: "2026-12-19" });
  });

  it("checks enough places for the whole party in a weekly pattern or a continuous stay", () => {
    const start = "2026-12-16";
    const next = "2026-12-17";
    const last = "2026-12-18";
    const slots = { [start]: { shared: 1 }, [next]: { shared: 2 }, [last]: { shared: 2 } };
    const party = { first: start, last: next, dogs: 2, service: "boarding" } as const;
    expect(unavailableBookingDays(party, today, slots)).toEqual([{ date: start, reason: "insufficient", available: 1 }]);
    expect(nextOpenStay(party, today, slots)).toEqual({ ...party, first: next, last });
    expect(unavailableBookingDays({ ...party, service: "daycare", last, visits: [start, last] }, today,
      { ...slots, [next]: { shared: 0 } })).toEqual([{ date: start, reason: "insufficient", available: 1 }]);
    for (const dogs of [0, 1.5, 101]) expect(stayLength({ ...party, dogs }, today)).toBeNull();
  });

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

  it("applies a standing daily limit as the booking window rolls, with explicit date overrides", () => {
    const defaults: DayPlan = { mode: "separate", daycare: { capacity: 3, booked: 0 }, boarding: { capacity: 3, booked: 0 } };
    const plans = { "2026-12-17": { mode: "shared", shared: { capacity: 0, booked: 0 } } } as const;
    const slots = publicSlots(plans, today, { "2026-12-16": [{ service: "boarding", dogs: 2 }] }, defaults);
    expect(slots[today]).toEqual({ daycare: 3, boarding: 3 });
    expect(slots["2026-12-16"]).toEqual({ daycare: 3, boarding: 1 });
    expect(slots["2026-12-17"]).toEqual({ shared: 0 });
    expect(slots["2027-02-28"]).toEqual({ daycare: 3, boarding: 3 });
    expect(slots["2027-03-01"]).toBeUndefined();
    expect(publicSlots(plans, "2027-01-01", {}, defaults)["2027-03-31"]).toEqual({ daycare: 3, boarding: 3 });
  });

  it("validates real Central calendar dates and includes both ends of a range across a clock change", () => {
    expect(omahaToday(new Date("2026-12-16T04:00:00Z"))).toBe(today);
    expect(datesInRange("2027-03-13", "2027-03-15", today)).toEqual(["2027-03-13", "2027-03-14", "2027-03-15"]);
    expect(datesInRange("2027-02-29", "2027-02-29", today)).toEqual([]);
    expect(datesInRange("2026-12-14", "2026-12-16", today)).toEqual([]);
    expect(datesInRange("2026-12-16", "2026-12-15", today)).toEqual([]);
    expect(datesInRange(today, "2028-12-16", today)).toHaveLength(733);
  });

  it("loads a selected far-future month and verifies boarding and recurring care without a booking horizon", () => {
    const range = monthAvailabilityRange("2040-02", today)!;
    expect(range).toEqual({ first: "2040-02-01", last: "2040-02-29" });
    expect(monthAvailabilityRange("2041-13", today)).toBeNull();
    const booking = { service: "boarding" as const, first: "2040-02-26", last: "2040-02-29", dogs: 2 };
    expect(stayLength(booking, today)).toBe(3);
    expect(stayLength({ ...booking, last: "2040-10-29" }, today)).toBe(246);
    expect(stayLength({ ...booking, last: "9999-12-31" }, today)).toBeNull();
    expect(publicSlots({}, today, {}, shared, { first: "9999-12-30", last: "9999-12-31" }))
      .toEqual({ "9999-12-30": { shared: 3 } });
    expect(validDaycareVisits(["2040-02-29", "2040-03-07"], today)).toBe(true);
    expect(validDaycareVisits(["2040-02-29", "2040-05-01"], today)).toBe(true);
    const slots = publicSlots({ "2040-02-29": separate }, today,
      { "2040-02-27": [{ service: "boarding", dogs: 3 }] }, shared, range);
    expect(Object.keys(slots)).toHaveLength(29);
    expect(slots["2040-02-29"]).toEqual({ daycare: 0, boarding: 3 });
    expect(unavailableBookingDays(booking, today, slots)).toEqual([{ date: "2040-02-27", reason: "full" }]);
  });

  it("requires explicit whole numbers and preserves closed or overbooked dates", () => {
    const form = new FormData();
    form.set("mode", "shared");
    form.set("sharedCapacity", "0");
    form.set("sharedBooked", "1");
    expect(readDayPlan(form)).toEqual({ mode: "shared", shared: { capacity: 0, booked: 1 } });
    expect(readDayPlan(form, true)).toEqual({ mode: "shared", shared: { capacity: 0, booked: 0 } });
    for (const invalid of ["", "1.5", "-1", "101", "1e2"]) {
      form.set("sharedCapacity", invalid);
      expect(readDayPlan(form)).toBeNull();
    }
  });
});
