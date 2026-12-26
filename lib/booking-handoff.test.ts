import { describe, expect, it } from "vitest";
import { allowedTimes, bookingHandoffMessage, bookingTimeIssue, emptyTimes } from "./booking-handoff";
import type { BookingStay } from "./availability";

const times = { dropoffTime: "07:00", pickupTime: "17:30" };
const milo = { dogName: "Milo", dogWeight: "12.5", crateTrained: "yes" };
const george = { dogName: "George", dogWeight: "60", crateTrained: "no" };
const dates = ["2027-04-06", "2027-04-20"];
const weekly: BookingStay = { service: "daycare", first: dates[0], last: dates[1], visits: dates, dogs: 2 };

describe("dates and times step", () => {
  const beforeVisit = Date.parse("2027-04-05T12:00:00Z");
  const morningPickup = { dropoffTime: "17:45", pickupTime: "08:15" };
  const single: BookingStay = { service: "daycare", first: dates[0], last: dates[0] };

  it.each(["website", "nextdoor", "text"] as const)("requires both times before %s requests", channel => {
    expect(bookingTimeIssue(single, emptyTimes, channel, beforeVisit)?.field).toBe("dropoffTime");
    expect(bookingTimeIssue(single, { ...times, pickupTime: "" }, channel, beforeVisit)?.field).toBe("pickupTime");
    expect(bookingTimeIssue(single, times, channel, beforeVisit)).toBeNull();
  });

  it("allows a date-only Rover handoff but rejects a partial time", () => {
    expect(bookingTimeIssue(single, emptyTimes, "rover", beforeVisit)).toBeNull();
    expect(bookingTimeIssue(single, { ...times, dropoffTime: "" }, "rover", beforeVisit)?.field).toBe("dropoffTime");
  });

  it("allows a morning pickup after an overnight stay and checks the order for each visit", () => {
    expect(bookingTimeIssue({ ...single, service: "boarding", last: "2027-04-07" }, morningPickup, "website", beforeVisit)).toBeNull();
    for (const stay of [single, weekly, { ...weekly, ongoing: [2] }]) {
      expect(bookingTimeIssue(stay, morningPickup, "website", beforeVisit)?.field).toBe("pickupTime");
      expect(bookingTimeIssue(stay, { ...times, pickupTime: times.dropoffTime }, "website", beforeVisit)?.field).toBe("pickupTime");
    }
  });

  it("checks Omaha local time and the quarter-hour grid", () => {
    expect(bookingTimeIssue(single, times, "website", Date.parse("2027-04-06T12:00:01Z"))?.field).toBe("dropoffTime");
    expect(bookingTimeIssue(single, { ...times, pickupTime: "14:10" }, "website", beforeVisit)).not.toBeNull();
  });

  it("excludes unsafe Sunday times and checks clock changes on later visits", () => {
    const early = { dropoffTime: "02:15", pickupTime: "16:45" };
    const series = { ...weekly, visits: ["2027-03-07", "2027-03-14"], first: "2027-03-07", last: "2027-03-14" };
    const earlyHours = { dropoffStart: "01:00", dropoffEnd: "12:00", pickupStart: "12:00", pickupEnd: "17:00" };
    expect(allowedTimes([0], early, earlyHours)).toEqual({ ...early, dropoffTime: "" });
    expect(allowedTimes([1], early, earlyHours)).toEqual(early);
    expect(bookingTimeIssue(series, early, "website", 0)).not.toBeNull();
    expect(bookingTimeIssue(series, times, "website", 0)).toBeNull();
  });
});

describe("booking handoff", () => {
  it("includes only the selected weekly visits, both windows and every dog for Nextdoor", () => {
    const message = bookingHandoffMessage("nextdoor", weekly, times, [milo, george]);
    expect(message).toContain("Tue, Apr 6, 2027; Tue, Apr 20, 2027");
    expect(message).not.toContain("Apr 13");
    expect(message).toContain("6:30");
    expect(message).toContain("6:00");
    expect(message).toContain("Milo · 12.5 lb · crate-trained");
    expect(message).toContain("George · 60 lb · crate-trained: no");
    expect(bookingHandoffMessage("nextdoor", weekly, times, [milo])).toBe("");
  });

  it("lets Rover reuse pet profiles and take the dates alone, or both valid times", () => {
    const noTimes = { dropoffTime: "", pickupTime: "" };
    const message = bookingHandoffMessage("rover", weekly, noTimes, [milo, george]);
    expect(message).toContain("Dogs: 2");
    expect(message).not.toMatch(/Milo|George|window/);
    expect(bookingHandoffMessage("rover", weekly, times, [])).toContain("Pickup window");
    expect(bookingHandoffMessage("rover", weekly, { ...times, pickupTime: "17:45" }, [])).toContain("Pickup window");
    expect(bookingHandoffMessage("rover", weekly, { ...times, pickupTime: "17:10" }, [])).toBe("");
    expect(bookingHandoffMessage("rover", weekly, { ...noTimes, pickupTime: times.pickupTime }, [])).toBe("");
    const dst: BookingStay = { service: "daycare", first: "2027-03-07", last: "2027-03-14",
      visits: ["2027-03-07", "2027-03-14"] };
    expect(bookingHandoffMessage("rover", dst, { ...times, dropoffTime: "02:30" }, [])).toBe("");
  });
});
