import { describe, expect, it } from "vitest";
import { defaultBookingHours, timeOptions, validBookingHours, withinBookingHours } from "./booking-hours";
import { allowedTimes } from "./booking-handoff";
import { handoffWindow, retimedDetails } from "./booking-details";

const custom = { dropoffStart: "07:15", dropoffEnd: "10:45", pickupStart: "14:30", pickupEnd: "19:15" };

describe("public booking hours", () => {
  it.each(["dropoffTime", "pickupTime"] as const)("limits %s to 57 quarter hours, inclusive", field => {
    const options = timeOptions.filter(({ value }) => withinBookingHours(defaultBookingHours, field, value));
    expect(options).toHaveLength(57);
    expect(options[0]).toEqual({ value: "06:30", label: "6:30 AM" });
    expect(options.at(-1)).toEqual({ value: "20:30", label: "8:30 PM" });
    expect(options.map(({ value }) => value)).toEqual(Array.from({ length: 57 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 1, 6, 30 + 15 * i)).toISOString().slice(11, 16)));
    for (const time of ["06:15", "06:31", "20:45", "6:30", "12:60", "12:00Z", "24:00", ""]) {
      expect(withinBookingHours(defaultBookingHours, field, time)).toBe(false);
    }
  });

  it("allows independent ranges, including a fixed appointment, while keeping same-day care possible", () => {
    expect(validBookingHours(custom)).toBe(true);
    expect(validBookingHours({ ...custom, dropoffEnd: custom.dropoffStart })).toBe(true);
    expect(validBookingHours({ ...custom, dropoffStart: "00:00", pickupEnd: "23:45" })).toBe(true);
    for (const value of [null, {}, { ...custom, dropoffStart: undefined }, { ...custom, pickupStart: "16:05" },
      { ...custom, pickupStart: "20:00" }, { ...custom, dropoffEnd: "06:45" },
      { ...custom, pickupStart: "07:00", pickupEnd: "07:15" }]) {
      expect(validBookingHours(value)).toBe(false);
    }
  });

  it("keeps valid saved times and clears obsolete values without shifting either appointment", () => {
    const times = { dropoffTime: "07:15", pickupTime: "19:15" };
    expect(allowedTimes(undefined, times, custom)).toEqual(times);
    expect(allowedTimes([1, 3], { ...times, pickupTime: "10:45" }, custom)).toEqual({ ...times, pickupTime: "" });
    expect(allowedTimes([0], { ...times, dropoffTime: "14:30" }, custom)).toEqual({ ...times, dropoffTime: "" });
    expect(allowedTimes(undefined, times, null)).toEqual({ dropoffTime: "", pickupTime: "" });
  });

  it("preserves reminder windows even at the limits and for older stays", () => {
    expect(handoffWindow("2027-01-14T06:30").start).toBe("2027-01-14T12:00:00Z");
    expect(handoffWindow("2027-01-14T20:30").end).toBe("2027-01-15T03:00:00Z");
    expect(handoffWindow("2027-01-14T05:15").start).toBe("2027-01-14T10:45:00Z");
  });

  it("lets staff adjust a prior stay outside the public booking hours", () => {
    const first = "2027-01-14", last = "2027-01-15";
    const original = { dogName: "Milo", weight: 12, crateTrained: true,
      dropoff: first + "T05:15", pickup: last + "T21:30" };
    const form = new FormData();
    form.set("dropoffTime", "05:45");
    form.set("pickupTime", "21:00");
    expect(retimedDetails(form, original, first, last)).toEqual({
      ...original, dropoff: first + "T05:45", pickup: last + "T21:00",
    });
    expect(original.dropoff).toBe(first + "T05:15");
    expect(original.pickup).toBe(last + "T21:30");
  });
});
