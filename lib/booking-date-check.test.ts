import { describe, expect, it } from "vitest";
import { calendarCheck, dateGuidance } from "./booking-date-check";
import type { BookingStay, DailySlots } from "./availability";

const today = "2027-01-01";
const stay: BookingStay = { service: "boarding", first: "2027-01-30", last: "2027-02-01", dogs: 2 };
const slots: Record<string, DailySlots> = {
  "2027-01-30": { shared: 3 }, "2027-01-31": { daycare: 1, boarding: 0 },
  "2027-02-01": { shared: 2 }, "2027-02-02": { shared: 2 }, "2027-02-03": { shared: 3 },
};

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
