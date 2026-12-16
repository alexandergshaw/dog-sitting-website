import { describe, expect, it } from "vitest";
import { publicSlots } from "./availability";
import { hasCapacity } from "./booking-requests";
import { bookingOccupancy, indexGoogleBookings, occupiedDates, type GoogleSettings } from "./google-bookings";

const settings: GoogleSettings = {
  bookingCalendarId: "website@example.com", roverCalendarId: "rover@example.com",
  boardingText: "boarding", daycareText: "daycare", confirmedText: "", oneDogPerBooking: false,
};

describe("Google Calendar availability", () => {
  it("uses confirmed Rover service labels and the listed dogs, skipping inquiries even when Google marks them confirmed", () => {
    expect(bookingOccupancy({ status: "confirmed", summary: "Milo: doggy day care" }, settings, true))
      .toEqual({ service: "daycare", dogs: 1 });
    expect(bookingOccupancy({ status: "confirmed", summary: "Milo and George / Example Client: [Imported] boarding" }, settings, true))
      .toEqual({ service: "boarding", dogs: 2 });
    expect(bookingOccupancy({ status: "confirmed", summary: "Milo, George, and Poppy: boarding request" }, settings, true))
      .toBeNull();
    expect(bookingOccupancy({ status: "confirmed", summary: "Milo: meet-and-greet" }, settings, true)).toBeNull();
  });

  it("treats an all-day end as exclusive and includes an occupied day across Omaha midnight", () => {
    expect(occupiedDates({ start: { date: "2027-03-13" }, end: { date: "2027-03-15" } }, "2027-03-13", "2027-03-17"))
      .toEqual(["2027-03-13", "2027-03-14"]);
    expect(occupiedDates({
      start: { dateTime: "2027-03-14T05:00:00Z" }, end: { dateTime: "2027-03-14T06:15:00Z" },
    }, "2027-03-13", "2027-03-17")).toEqual(["2027-03-13", "2027-03-14"]);
    expect(occupiedDates({
      start: { dateTime: "2027-03-13T23:30:00", timeZone: "America/Chicago" },
      end: { dateTime: "2027-03-14T00:10:00", timeZone: "America/Chicago" },
    }, "2027-03-13", "2027-03-17")).toEqual(["2027-03-13", "2027-03-14"]);
    expect(() => occupiedDates({
      start: { dateTime: "2027-03-13T23:30:00" }, end: { dateTime: "2027-03-14T00:10:00" },
    }, "2027-03-13", "2027-03-17")).toThrow("Invalid Google Calendar event span");
  });

  it("counts website events exactly once and withholds remaining numbers affected by unreadable Rover events", () => {
    const day = "2027-01-04";
    const websiteEvent = {
      id: "a1", start: { date: day }, end: { date: "2027-01-05" },
      extendedProperties: { private: { dogDenBooking: "abc", service: "daycare", dogs: "2" } },
    };
    const roverEvent = { id: "b1", start: { date: day }, end: { date: "2027-01-05" }, summary: "Overnight Boarding" };
    const occupied = indexGoogleBookings([
      { events: [websiteEvent, websiteEvent], canBeRover: false },
      { events: [roverEvent], canBeRover: true },
    ], settings, day, day);
    const slots = publicSlots({ [day]: { mode: "separate",
      daycare: { capacity: 4, booked: 1 }, boarding: { capacity: 3, booked: 0 },
    } }, day, occupied);
    expect(slots[day]).toEqual({ daycare: 1, boarding: undefined });
    expect(hasCapacity({ id: "r1", first: day, last: day, service: "daycare", dogs: 1 }, day, slots)).toBe(true);
    expect(hasCapacity({ id: "r2", first: day, last: day, service: "daycare", dogs: 2 }, day, slots)).toBe(false);
    expect(hasCapacity({ id: "r3", first: day, last: day, service: "boarding", dogs: 1 }, day, slots)).toBe(false);
  });

  it("counts confirmed point-in-time Rover stays on their Omaha calendar date", () => {
    const day = "2027-01-04";
    const next = "2027-01-05";
    const stamp = { dateTime: "2027-01-05T05:00:00Z" };
    const booking = { id: "point", status: "confirmed", summary: "Milo: boarding", start: stamp, end: stamp };
    const request = { ...booking, id: "request", summary: "George: boarding request" };
    const midnight = { dateTime: "2027-01-05T06:00:00Z" };
    const later = { ...booking, id: "next", start: midnight, end: { dateTime: next + "T00:00:00-06:00" } };
    const visits = indexGoogleBookings([{ events: [booking, request, later], canBeRover: true }], settings, day, next);
    expect(visits).toEqual({
      [day]: [{ service: "boarding", dogs: 1 }],
      [next]: [{ service: "boarding", dogs: 1 }],
    });
    expect(() => occupiedDates(booking, day, next)).toThrow("Invalid Google Calendar event span");
    expect(() => occupiedDates({ ...booking, start: midnight }, day, next, true))
      .toThrow("Invalid Google Calendar event span");
    const website = { ...booking, extendedProperties: { private: { dogDenBooking: "abc", service: "daycare" } } };
    expect(() => indexGoogleBookings([{ events: [website], canBeRover: true }], settings, day, next))
      .toThrow("Invalid Google Calendar event span");
  });
});
