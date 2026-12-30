import { describe, expect, it } from "vitest";
import { planVisits, reviewedBooking, remainingRequests } from "./visit-decisions";
import type { BookingRequest } from "./booking-requests";
import { bookingCalendarFile } from "./booking-calendar-file";
import { bookingDropoffs } from "./booking-requests";
import { suggestedTotal } from "./booking-payment";
import { buildSchedule } from "./admin-schedule";

const first = "2035-05-01", second = "2035-05-08", third = "2035-05-15", last = "2035-05-22";
const today = "2035-04-01", alternate = "2035-05-09";
const series: BookingRequest = {
  id: "123", service: "daycare", first, last, visits: [first, second, third, last],
  createdAt: 1, status: "pending", dogs: 1, email: "owner@example.invalid",
  details: { dogName: "Maple", dropoff: first + "T08:30", pickup: first + "T17:15", weight: 9, crateTrained: true },
};
const rates = { daycare: 2000, boarding: 2000 };
const mixed = { [first]: "decline", [second]: alternate, [third]: "approve" };

describe("Care Calendar decisions", () => {
  it("rebases a single approval and omits every other day from price, schedule, reminders and calendar", () => {
    const plan = planVisits(series, mixed, today)!;
    expect(plan).toMatchObject({ approved: [third], declined: [first], offers: { [second]: alternate }, held: [last] });
    const approved = reviewedBooking(series, plan);
    expect(approved.first).toBe(third);
    expect(approved.last).toBe(third);
    expect(approved.visits).toBeUndefined();
    expect(approved.details?.pickup).toBe(third + "T17:15");
    expect(bookingDropoffs(approved)).toEqual([third + "T08:30"]);
    expect(suggestedTotal(approved, rates)).toBe(2000);
    const calendar = bookingCalendarFile(approved)!;
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(calendar).toContain("20350515");
    expect(calendar).not.toMatch(/203505(?:01|08|09|22)/);
    expect(buildSchedule([...series.visits!, alternate].sort(), [{ ...approved, status: "approved" }], []).days
      .filter(day => day.stays.length).map(day => day.date)).toEqual([third]);
  });

  it("keeps offers pending for explicit confirmation and never accepts an arbitrary substituted date", () => {
    const plan = planVisits(series, mixed, today)!;
    const [pending] = remainingRequests(series, plan);
    expect(pending).toMatchObject({ status: "pending", parentId: series.id, visits: [second, last], offers: { [second]: alternate } });
    expect(planVisits(pending, { [second]: "approve" }, today)).toBeNull();
    expect(planVisits(pending, { [alternate]: "accept" }, today)).toBeNull();
    const replied = planVisits(pending, { [second]: "accept", [last]: "approve" }, today)!;
    expect(replied.approved).toEqual([alternate, last]);
    expect(reviewedBooking(pending, replied).details?.dropoff).toBe(alternate + "T08:30");
    expect(remainingRequests(pending, replied)).toHaveLength(0);
  });

  it("preserves unhandled early visits and an independent ongoing tail beyond the initial preview", () => {
    const ongoing = { ...series, ongoing: [2] };
    const july = "2035-07-03";
    const plan = planVisits(ongoing, { [first]: "approve", [july]: "decline" }, today)!;
    expect(reviewedBooking(ongoing, plan).ongoing).toBeUndefined();
    const [held, continuation] = remainingRequests(ongoing, plan);
    expect(held.visits).toContain("2035-06-26");
    expect(held.visits).not.toContain(july);
    expect(continuation).toMatchObject({ first: "2035-07-10", ongoing: [2], status: "pending" });
    expect(continuation.visits).toHaveLength(8);
    expect(planVisits(ongoing, { [first]: "2035-07-10" }, today)).toBeNull();
  });

  it("rejects invalid, duplicate, stale and conflicting choices without dropping valid later visits", () => {
    const invalid: Record<string, string>[] = [{}, { [first]: first }, { [first]: second }, { [first]: "invalid" },
      { [alternate]: "approve" }, { [first]: alternate, [second]: alternate }, { [first]: "accept" },
      { [first]: "9999-12-31" }, { [first]: "2035-02-29" }, { [first]: "2034-01-01" }];
    for (const choices of invalid) {
      expect(planVisits(series, choices, today)).toBeNull();
    }
    expect(planVisits(series, { [first]: "approve" }, second)).toBeNull();
    expect(planVisits(series, mixed, second)).not.toBeNull();
    expect(planVisits({ ...series, status: "approved" }, mixed, today)).toBeNull();
    expect(planVisits({ ...series, service: "boarding" }, mixed, today)).toBeNull();
    expect(planVisits({ ...series, visits: undefined }, mixed, today)).toBeNull();
  });
});
