import { describe, expect, it } from "vitest";
import { buildSchedule, dayBoardingRoster, scheduleWeek } from "./admin-schedule";
import type { BookingRequest } from "./booking-requests";
import { indexGoogleBookings, type GoogleEvent, type GoogleSettings } from "./google-bookings";
import { scheduleDriveAssigned } from "./schedule-drives";

const dates = scheduleWeek("2026-12-20", "2026-12-20").dates;
const settings: GoogleSettings = {
  bookingCalendarId: "website@example.test", roverCalendarId: "rover@example.test",
  boardingText: "boarding", daycareText: "daycare", confirmedText: "", oneDogPerBooking: false,
};
const boarding: BookingRequest = {
  id: "board", service: "boarding", status: "approved", first: "2026-12-13", last: "2026-12-16", dogs: 2,
  email: "owner@example.test", createdAt: 0,
  details: { dogName: "Maple", weight: 14, crateTrained: true, dropoff: "2026-12-13T18:00", pickup: "2026-12-16T00:10",
    additionalDogs: [{ dogName: "Fern", weight: 12, crateTrained: false }] },
};
const weekly: BookingRequest = {
  ...boarding, id: "series", service: "daycare", first: "2026-12-14", last: "2026-12-18",
  visits: ["2026-12-14", "2026-12-18"], dogs: 1,
  details: { dogName: "Poppy", weight: 10, crateTrained: true, dropoff: "2026-12-14T09:00", pickup: "2026-12-14T17:00" },
};

describe("owner schedule", () => {
  it("follows a moved visit with the same drive IDs and omits only a skipped visit", () => {
    const series = { ...weekly, ongoing: [1, 5] };
    const week = ["2027-04-05", "2027-04-06", "2027-04-09", "2027-04-12"];
    const before = buildSchedule(week, [series], []).days;
    const ref = { id: "fixture", originalStart: "2027-04-05" };
    const instances = { stay: ref, pickup: ref, dropoff: ref };
    const times = { dropoff: "2027-04-06T10:15", pickup: "2027-04-06T18:30" };
    const after = buildSchedule(week, [{ ...series, visitExceptions: {
      "2027-04-05": { times, instances }, "2027-04-09": { times: null, instances },
    } }], []).days;
    expect(after.map(day => day.stays.length)).toEqual([0, 1, 0, 1]);
    expect(after.map(day => day.handoffs.length)).toEqual([0, 2, 0, 2]);
    expect(after[1].stays[0].occurrence).toEqual({ original: week[0], times, version: 1 });
    expect(after[1].handoffs.map(item => item.id)).toEqual(before[0].handoffs.map(item => item.id));
    expect(after[1].handoffs[0].label).toMatch(/9:45.*10:45/);
    expect(after[3]).toEqual(before[3]);
  });
  it("keeps an ongoing series and its paired handoffs visible beyond its initial window", () => {
    const later = ["2027-04-05", "2027-04-06", "2027-04-09"];
    const { days } = buildSchedule(later, [{ ...weekly, ongoing: [1, 5] }], []);
    expect(days.map(day => day.stays.map(stay => stay.name))).toEqual([["Poppy"], [], ["Poppy"]]);
    expect(days[2].stays[0].dates).toEqual({ first: later[2], last: later[2] });
    expect(days[2].handoffs.map(item => item.kind)).toEqual(["dropoff", "pickup"]);
  });
  it("uses Monday-to-Sunday Omaha dates with bounded navigation", () => {
    expect(dates[0]).toBe("2026-12-14");
    expect(dates.at(-1)).toBe("2026-12-20");
    expect(scheduleWeek("2026-02-30", "2026-12-20").dates).toEqual(dates);
    expect(scheduleWeek("1900-01-01", "2026-12-20").dates).toEqual(dates);
    expect(scheduleWeek("2040-02-29", "2026-12-20").dates).toContain("2040-02-29");
  });

  it("preserves overlapping stays, checkout, handoff windows and selected visits only", () => {
    const { days } = buildSchedule(dates, [boarding, weekly, { ...weekly, id: "pending", status: "pending" },
      { ...weekly, id: "cancelled", status: "cancelled" }], []);
    expect(days.map(day => day.stays.map(stay => stay.name))).toEqual([
      ["Maple and Fern", "Poppy"], ["Maple and Fern"], ["Maple and Fern"], [], ["Poppy"], [], [],
    ]);
    expect(days[0].handoffs.map(handoff => handoff.kind)).toEqual(["dropoff", "pickup"]);
    expect(days[0].handoffs[0].label).toMatch(/8:30.*9:30/u);
    expect(days[2].handoffs[0].label).toMatch(/Dec 15.*Dec 16/u);
    expect(days[4].handoffs[0].id).not.toBe(days[0].handoffs[0].id);
    expect(days[0].handoffs[0].id).not.toBe(days[0].handoffs[1].id);
    const retimed = { ...weekly, details: { ...weekly.details!, dropoff: "2026-12-14T10:00" } };
    expect(buildSchedule(dates, [retimed], []).days[0].handoffs[0].id).toBe(days[0].handoffs[0].id);
  });

  it("keeps named boarding carryovers and checkout visible without carrying daycare between visits", () => {
    const arrival: BookingRequest = { ...boarding, id: "arriving", first: "2026-12-15", last: "2026-12-17",
      details: { ...boarding.details!, additionalDogs: undefined, dogName: "Clover" }, dogs: 1 };
    const { days } = buildSchedule(dates, [boarding, weekly, arrival], []);
    expect(dayBoardingRoster(days[0]).carryovers.map(stay => stay.name)).toEqual(["Maple and Fern"]);
    expect(dayBoardingRoster(days[0]).daycare.map(stay => stay.name)).toEqual(["Poppy"]);
    expect(dayBoardingRoster(days[1]).arrivals.map(stay => stay.name)).toEqual(["Clover"]);
    expect(dayBoardingRoster(days[1]).daycare).toEqual([]);
    expect(dayBoardingRoster(days[2]).carryovers.map(stay => [stay.name, stay.dates?.last])).toEqual([
      ["Clover", "2026-12-17"], ["Maple and Fern", "2026-12-16"],
    ]);
    expect(dayBoardingRoster(days[4]).carryovers).toEqual([]);
    expect(dayBoardingRoster(days[4]).daycare.map(stay => stay.name)).toEqual(["Poppy"]);
  });

  it("imports confirmed Rover stays once and keeps calendar-only timing explicit", () => {
    const rover: GoogleEvent = { id: "same", status: "confirmed", summary: "Hazel / Example Owner: boarding",
      start: { date: "2026-12-14" }, end: { date: "2026-12-16" } };
    const timed: GoogleEvent = { id: "timed", status: "confirmed", summary: "Daisy: doggy daycare",
      start: { dateTime: "2026-12-17T08:30:00-06:00" }, end: { dateTime: "2026-12-17T16:00:00-06:00" } };
    const { days, skippedRover } = buildSchedule(dates, [], [
      rover, rover, timed,
      { ...rover, id: "request", summary: "Unconfirmed: boarding request" },
      { ...rover, id: "tentative", status: "tentative" }, { ...rover, id: "cancelled", status: "cancelled" },
      { ...rover, id: "website", extendedProperties: { private: { dogDenBooking: "book" } } },
      { ...rover, id: "broken", start: {} },
    ], settings);
    expect(skippedRover).toBe(1);
    expect(days.map(day => day.stays.map(stay => stay.name))).toEqual([["Hazel"], ["Hazel"], [], ["Daisy"], [], [], []]);
    expect(days[0].handoffs[0]).toMatchObject({ kind: "dropoff", stay: { source: "Rover" } });
    expect(days[1].handoffs[0].label).toBeUndefined();
    expect(days[3].handoffs[0].label).toBe("8:30 AM · Rover calendar");
    expect(days[3].handoffs[1].label).toBe("4:00 PM · Rover calendar");
  });

  it("uses Rover handoff legs for one boarding timeline and preserves old drive markers", () => {
    const drop: GoogleEvent = { id: "opening", status: "confirmed", summary: "Oak and Fern / Example Owner: [Drop-off] Boarding",
      description: "Open conversation on Rover: http://r.rover.com/stay-A",
      start: { dateTime: "2026-12-13T19:00:00-06:00" }, end: { dateTime: "2026-12-13T21:00:00-06:00" } };
    const pickup: GoogleEvent = { ...drop, id: "closing", summary: drop.summary!.replace("Drop-off", "Pick-up"),
      description: "Open conversation on Rover: https://r.rover.com/stay-A",
      start: { dateTime: "2026-12-20T17:30:00-06:00" }, end: { dateTime: "2026-12-20T17:30:00-06:00" } };
    const morning: GoogleEvent = { ...drop, id: "later-opening",
      start: { dateTime: "2026-12-22T08:00:00-06:00" }, end: { dateTime: "2026-12-22T08:00:00-06:00" } };
    const evening: GoogleEvent = { ...pickup, id: "later-closing",
      start: { dateTime: "2026-12-23T16:00:00-06:00" }, end: { dateTime: "2026-12-23T16:00:00-06:00" } };
    const input = [pickup, drop, morning, evening, { ...drop, id: "duplicate" },
      { ...drop, id: "request", summary: drop.summary + " request" }];
    const { days, skippedRover } = buildSchedule(dates, [], input, settings);
    expect(skippedRover).toBe(0);
    expect(days.map(day => day.stays.map(stay => stay.name))).toEqual(dates.map(() => ["Oak and Fern"]));
    expect(days.flatMap(day => day.handoffs)).toMatchObject([{ kind: "pickup", label: "5:30 PM · Rover calendar" }]);
    const leg = days.at(-1)!.handoffs[0];
    expect(scheduleDriveAssigned({ [leg.legacyDriveId!]: "2026-12-20" }, leg)).toBe(true);
    const slots = indexGoogleBookings([{ events: input, canBeRover: true }], settings, "2026-12-14", "2026-12-24");
    expect(slots["2026-12-16"]).toEqual([{ service: "boarding", dogs: 2 }]);
    expect(slots["2026-12-20"]).toEqual([{ service: "boarding", dogs: 2 }]);
    expect(slots["2026-12-21"]).toBeUndefined();
    expect(slots["2026-12-22"]).toEqual([{ service: "boarding", dogs: 2 }]);
  });

  it("shows a lone real handoff once and leaves possible occupied days uncertain", () => {
    const drop: GoogleEvent = { id: "unmatched", status: "confirmed", summary: "Oak: [Drop-off] Boarding",
      start: { dateTime: "2026-12-18T12:00:00-06:00" }, end: { dateTime: "2026-12-18T12:00:00-06:00" } };
    const { days, skippedRover } = buildSchedule(dates, [], [drop], settings);
    expect(skippedRover).toBe(1);
    expect(days.flatMap(day => day.stays)).toEqual([]);
    expect(days.flatMap(day => day.handoffs)).toMatchObject([{ kind: "dropoff", label: "12:00 PM · Rover calendar" }]);
    const slots = indexGoogleBookings([{ events: [drop], canBeRover: true }], settings, "2026-12-17", "2026-12-20");
    expect(slots["2026-12-17"]).toBeUndefined();
    expect(slots["2026-12-19"]).toEqual([{ service: "boarding" }]);
  });
});
