import { describe, expect, it } from "vitest";
import { calendarCheck, dateGuidance, limitingConflict } from "./booking-date-check";
import { publicSlots, serviceLimits, stayDogLimit, type BookingStay, type DailySlots } from "./availability";

const today = "2027-01-01";
const stay: BookingStay = { service: "boarding", first: "2027-01-30", last: "2027-02-01", dogs: 2 };
const slots: Record<string, DailySlots> = {
  "2027-01-30": { shared: 3 }, "2027-01-31": { daycare: 1, boarding: 0 },
  "2027-02-01": { shared: 2 }, "2027-02-02": { shared: 2 }, "2027-02-03": { shared: 3 },
};

describe("the dog counter uses the same capacity as the stay check", () => {
  it("retains freshly checked dates on Edit without treating unchecked days as closed", () => {
    const date = "2040-04-01";
    const chosen: BookingStay = { service: "daycare", first: date, last: date, dogs: 2 };
    const old = { month: "2040-04", slots: { [date]: { shared: 3 } } };
    const updated = { [date]: { shared: 1 } };
    expect(calendarCheck(chosen, today, slots, old, updated)).toMatchObject({
      status: "blocked", conflicts: [{ date, reason: "insufficient", available: 1 }],
    });
    expect(calendarCheck({ ...chosen, dogs: 1 }, today, slots, old, updated)).toEqual({ status: "available", dogLimit: 1 });
    expect(calendarCheck(chosen, today, slots, old, { [date]: {} })).toMatchObject({ status: "blocked" });
    expect(calendarCheck({ ...chosen, last: "2040-04-02" }, today, slots, undefined, updated)).toBeNull();
    expect(calendarCheck({ ...stay, first: stay.last, last: "2027-02-02" }, today, slots, undefined, { [stay.last]: { shared: 0 } }))
      .toMatchObject({ status: "blocked", conflicts: [{ date: stay.last, reason: "full" }] });
  });

  it("uses the most restrictive date when availability changes after entering details", () => {
    const first = { date: stay.first, reason: "insufficient", available: 2 } as const;
    const last = { date: stay.last, reason: "insufficient", available: 1 } as const;
    expect(limitingConflict([first, last])).toEqual({ conflict: last, limit: 1 });
    expect(limitingConflict([last, { date: stay.first, reason: "full" }]).limit).toBe(0);
    expect(limitingConflict([{ date: stay.first, reason: "unknown" }, last]).limit).toBe(0);
  });

  it("publishes only shared or service-specific openings, including a zero limit", () => {
    expect(serviceLimits(null)).toBeNull();
    expect(serviceLimits({ mode: "shared", shared: { capacity: 4, booked: 1 } })).toEqual({ shared: 3 });
    expect(serviceLimits({ mode: "separate", daycare: { capacity: 1, booked: 2 }, boarding: { capacity: 5, booked: 1 } }))
      .toEqual({ daycare: 0, boarding: 4 });
  });

  it("counts confirmed dogs and the lowest opening including the boarding pickup day", () => {
    const open = publicSlots({ [stay.last]: { mode: "shared", shared: { capacity: 4, booked: 0 } } }, today, {
      [stay.first]: [{ service: "daycare", dogs: 2 }],
      "2027-01-31": [{ service: "boarding", dogs: 1 }],
      [stay.last]: [{ service: "daycare", dogs: 2 }],
    }, { mode: "separate", boarding: { capacity: 4, booked: 0 }, daycare: { capacity: 3, booked: 0 } }, stay);
    expect(calendarCheck(stay, today, open)).toEqual({ status: "available", dogLimit: 2 });
    expect(stayDogLimit({ ...stay, service: "daycare" }, today, open)).toBe(1);
    expect(stayDogLimit(stay, today, { ...open, "2027-01-31": { boarding: 1 } })).toBe(1);
    expect(stayDogLimit(stay, today, { ...open, [stay.last]: { daycare: 3 } })).toBe(0);
  });

  it("uses the actual series visits, including the eighth week of never-ending daycare", () => {
    const visits = ["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29", "2027-02-05", "2027-02-12", "2027-02-19"];
    const weekly: BookingStay = { service: "daycare", first: today, last: visits[7], visits, ongoing: [5] };
    const dates = Object.fromEntries(visits.map(date => [date, { daycare: 4 }]));
    dates[visits[7]].daycare = 1;
    expect(calendarCheck(weekly, today, dates)).toEqual({ status: "available", dogLimit: 1 });
    expect(stayDogLimit({ ...weekly, ongoing: undefined, visits: visits.slice(0, 7), last: visits[6] }, today, dates)).toBe(4);
  });

  it("can raise the limit on an override date without using it on the rest of the stay", () => {
    const extra = { month: "2040-04", slots: { "2040-04-01": { shared: 5 }, "2040-04-02": { boarding: 2 } } };
    const future: BookingStay = { service: "boarding", first: "2040-04-01", last: "2040-04-02" };
    expect(calendarCheck(future, today, slots, extra)).toEqual({ status: "available", dogLimit: 2 });
    expect(calendarCheck({ ...future, service: "daycare", last: future.first }, today, slots, extra))
      .toEqual({ status: "available", dogLimit: 5 });
    expect(calendarCheck(future, today, slots)).toBeNull();
  });
});

describe("date feedback before entering times", () => {
  it("checks every day including pickup and offers the next stay of the same length and party size", () => {
    expect(calendarCheck(stay, today, slots)).toEqual({
      status: "blocked", conflicts: [{ date: "2027-01-31", reason: "full" }],
      next: { ...stay, first: "2027-02-01", last: "2027-02-03" },
    });
    const pickup = calendarCheck({ ...stay, first: "2027-02-01", last: "2027-02-03" }, today,
      { ...slots, "2027-02-03": { shared: 0 } });
    expect(pickup).toMatchObject({ status: "blocked", conflicts: [{ date: "2027-02-03", reason: "full" }] });
  });

  it("checks only the chosen visits and updates when the dog count changes", () => {
    const series: BookingStay = { ...stay, service: "daycare", visits: [stay.first, stay.last] };
    expect(calendarCheck(series, today, slots)?.status).toBe("available");
    const all = { ...series, visits: [stay.first, "2027-01-31", stay.last] };
    expect(calendarCheck(all, today, slots)).toEqual({ status: "blocked", next: null,
      conflicts: [{ date: "2027-01-31", reason: "insufficient", available: 1 }] });
    expect(calendarCheck({ ...all, dogs: 1 }, today, slots)?.status).toBe("available");
  });

  it("distinguishes closed days from months that still need to be fetched", () => {
    expect(calendarCheck(stay, today, {})).toMatchObject({ status: "blocked", conflicts: [
      { reason: "unknown" }, { reason: "unknown" }, { reason: "unknown" },
    ] });
    const future = { ...stay, first: "2040-03-31", last: "2040-04-01" };
    const extra = { month: "2040-04", slots: { "2040-04-01": { shared: 2 }, "2040-04-02": { shared: 2 } } };
    expect(calendarCheck(future, today, slots, extra)).toBeNull();
    expect(calendarCheck({ ...future, first: "2040-04-01", last: "2040-04-02" }, today, slots, extra)?.status).toBe("available");
  });

  it("explains the next date to select and invalid typed or weekly ranges", () => {
    const hint = (last: string, weekly = false, days = 0) =>
      dateGuidance({ ...stay, last, service: weekly ? "daycare" : "boarding" }, today, weekly, false, days, null);
    expect(hint("")).toContain("pickup date");
    expect(hint(stay.first)).toContain("after");
    expect(hint("2027-01-28")).toContain("after");
    expect(hint("2027-06-01")).toContain("92 nights");
    expect(hint(stay.last, true)).toContain("Repeat On");
    expect(hint(stay.last, true, 1)).toContain("two visits");
    expect(hint("2027-06-01", true, 1)).toContain("eight weeks");
  });
});
