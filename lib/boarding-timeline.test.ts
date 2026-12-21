import { describe, expect, it } from "vitest";
import { buildSchedule, scheduleWeek } from "./admin-schedule";
import { boardingTimeline } from "./boarding-timeline";
import type { BookingRequest } from "./booking-requests";
import type { GoogleEvent, GoogleSettings } from "./google-bookings";

const dates = scheduleWeek("2026-12-16", "2026-12-16").dates;
const settings: GoogleSettings = {
  bookingCalendarId: "website@example.test", roverCalendarId: "rover@example.test",
  boardingText: "boarding", daycareText: "daycare", confirmedText: "", oneDogPerBooking: false,
};

function stay(id: string, first: string, last: string): BookingRequest {
  return { id, first, last, service: "boarding", status: "approved", dogs: 1, createdAt: 0,
    email: "owner@example.test", details: { dogName: id, weight: 12, crateTrained: true,
      dropoff: first + "T09:00", pickup: last + "T16:00" } };
}

describe("boarding timeline", () => {
  it("packs a single bar per confirmed stay and keeps true endpoints distinct from week edges", () => {
    const { days } = buildSchedule(dates, [
      stay("Maple", "2026-12-12", "2026-12-16"),
      stay("Fern", "2026-12-15", "2026-12-16"),
      stay("Clover", "2026-12-17", "2026-12-23"),
      { ...stay("Daisy", "2026-12-15", "2026-12-17"), service: "daycare" },
      { ...stay("Oak", "2026-12-18", "2026-12-18"), status: "pending" },
    ], []);
    expect(boardingTimeline(days).bars.map(bar => [
      bar.stay.name, bar.start, bar.end, bar.lane, bar.dropoff?.column, bar.pickup?.column,
    ])).toEqual([
      ["Maple", 1, 3, 0, undefined, 3],
      ["Fern", 2, 3, 1, 2, 3],
      ["Clover", 4, 7, 0, 4, undefined],
    ]);
  });

  it("keeps a midnight Rover pickup on its actual date without extending occupancy or merging equal IDs", () => {
    const rover: GoogleEvent = {
      id: "Oak", status: "confirmed", summary: "Oak: boarding",
      start: { dateTime: "2026-12-15T17:00:00-06:00" },
      end: { dateTime: "2026-12-17T00:00:00-06:00" },
    };
    const { days } = buildSchedule(dates, [stay("Oak", "2026-12-17", "2026-12-17")], [rover], settings);
    expect(boardingTimeline(days).bars.map(bar => [
      bar.stay.source, bar.start, bar.end, bar.pickup?.column, bar.lane,
    ])).toEqual([["Rover", 2, 3, 4, 0], ["Website", 4, 4, 4, 1]]);
    expect(boardingTimeline(days.slice(3)).pickupsOnly).toMatchObject([
      { stay: { name: "Oak", source: "Rover" }, column: 1 },
    ]);
  });
});
