import { afterEach, describe, expect, it, vi } from "vitest";
import { availabilityCopy, bookingAvailability } from "./booking-availability";
import { bookingCalendarFile, bookingCalendarToken, canDownloadBookingCalendar } from "./booking-calendar-file";
import { bookingEmail } from "./booking-email-template";
import { confirmationHandoff } from "./booking-details";
import { guestConfirmationHtml } from "./guest-confirmation-html";
import type { BookingRequest } from "./booking-requests";

const id = "3c7d3f34-b826-4ea3-b7d3-6256ba76158e";
const details = { dogName: "Milo", weight: 12, crateTrained: true, dropoff: "2027-03-12T09:00", pickup: "2027-03-12T17:00" };
const request: BookingRequest = {
  id, email: "private@example.com", createdAt: Date.parse("2027-03-01"), status: "approved", dogs: 2,
  service: "daycare", first: "2027-03-12", last: "2027-03-26", visits: ["2027-03-12", "2027-03-26"], details,
};

afterEach(() => vi.unstubAllEnvs());

describe("booking calendar email", () => {
  it("shows each overnight date with its own time and escapes all names and personal notes", () => {
    const html = guestConfirmationHtml({
      request: { ...request, service: "boarding", visits: undefined, last: "2027-03-15", channel: "website",
        confirmationEmail: { approvedAt: 1, nextAttempt: 0, note: "One\n<img src=x>" } },
      details: { ...details, dogName: "<Milo>", pickup: "2027-03-15T18:15",
        additionalDogs: [{ dogName: "George & Co", weight: 13, crateTrained: true }] },
      dates: "March 12–15",
    });
    expect(html).toContain("See You Soon, &lt;Milo&gt; and George &amp; Co!");
    expect(html).toContain("One<br>&lt;img src=x&gt;");
    expect(html).toContain("Fri, Mar 12, 2027<br><strong>9:00 AM</strong>");
    expect(html).toContain("Mon, Mar 15, 2027<br><strong>6:15 PM</strong>");
    expect(html).not.toMatch(/windows?|8:30|9:30|5:45|6:45/i);
    expect(html.indexOf("Booking ODD-")).toBeGreaterThan(html.indexOf("Pickup"));
    expect(html).not.toMatch(/<a href=|private@example/);
  });

  it("keeps midnight windows in the admin preview and exact times in the recurring email", () => {
    const visit = { ...details, dropoff: "2027-03-12T00:15", pickup: "2027-03-12T23:45" };
    const html = guestConfirmationHtml({ request, dates: "Two visits", details: visit });
    expect(confirmationHandoff(visit.dropoff).window).toContain("11:45 PM (previous day)");
    expect(confirmationHandoff(visit.pickup).window).toContain("12:15 AM (next day)");
    expect(html).not.toMatch(/windows?|previous day|next day/i);
    expect(html).toContain(">12:15 AM</strong>");
    expect(html).toContain(">11:45 PM</strong>");
  });

  it.each([
    ["08:15", "8:15 AM", "7:45–8:45 AM"],
    ["17:45", "5:45 PM", "5:15–6:15 PM"],
    ["12:00", "12:00 PM", "11:30 AM–12:30 PM"],
  ])("puts the requested Omaha time first and keeps the hour around %s", (time, scheduled, window) => {
    const result = confirmationHandoff("2027-02-09T" + time);
    expect(result.scheduled).toBe(scheduled);
    expect(result.window.replace(/\s*–\s*/, "–").replace(/\s/g, " ")).toBe(window);
  });

  it("excludes skipped handoffs and uses their original recurring IDs when a visit moves", () => {
    const refs = (day: string) => ({
      stay: { id: "stay", originalStart: day },
      dropoff: { id: "dropoff", originalStart: day + "T13:30:00Z" },
      pickup: { id: "pickup", originalStart: day + "T21:30:00Z" },
    });
    const file = bookingCalendarFile({ ...request, ongoing: [5], visitExceptions: {
      "2027-03-19": { times: null, instances: refs("2027-03-19") },
      "2027-03-26": { times: { dropoff: "2027-03-27T10:15", pickup: "2027-03-27T18:00" },
        instances: refs("2027-03-26"), version: 2 },
    } })!;
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(4);
    expect(file.match(/RRULE:FREQ=WEEKLY/g)).toHaveLength(2);
    expect(file.match(/SEQUENCE:3/g)).toHaveLength(4);
    expect(file).toContain("EXDATE;TZID=America/Chicago:20270319T083000");
    expect(file).toContain("EXDATE;TZID=America/Chicago:20270319T163000");
    expect(file).toContain("RECURRENCE-ID;TZID=America/Chicago:20270326T083000");
    expect(file).toContain("RECURRENCE-ID;TZID=America/Chicago:20270326T163000");
    expect(file).toContain("DTSTART:20270327T144500Z");
    expect(file).toContain("DTSTART:20270327T223000Z");
    expect(file).not.toContain("COUNT=");
  });
  it("preserves the second 1:45 AM during Omaha's fall-back hour when a visit moves", () => {
    const file = bookingCalendarFile({ ...request, ongoing: [5], visitExceptions: {
      "2027-11-05": { times: { dropoff: "2027-11-07T02:15", pickup: "2027-11-07T12:00" }, instances: {
        stay: { id: "stay", originalStart: "2027-11-05" },
        dropoff: { id: "drop", originalStart: "2027-11-05T13:30:00Z" },
        pickup: { id: "pick", originalStart: "2027-11-05T21:30:00Z" },
      } },
    } })!;
    expect(file).toContain("RECURRENCE-ID;TZID=America/Chicago:20271105T083000");
    expect(file).toContain("DTSTART:20271107T074500Z");
  });
  it("exports recurring Omaha time windows without embedding a finite visit list", () => {
    const file = bookingCalendarFile({ ...request, ongoing: [5], details: { ...details, dropoff: "2027-03-12T00:15" } })!;
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(file).toContain("DTSTART;TZID=America/Chicago:20270311T234500");
    expect(file).toContain("DURATION:PT1H\r\nRRULE:FREQ=WEEKLY;BYDAY=TH");
    expect(file).toContain("DTSTART;TZID=America/Chicago:20270312T163000");
    expect(file).toContain("RRULE:FREQ=WEEKLY;BYDAY=FR");
    expect(file).toContain("BEGIN:VTIMEZONE");
    expect(file).not.toMatch(/UNTIL=|COUNT=/u);
  });
  it("previews only requested dates and distinguishes closed dates from insufficient capacity", () => {
    const snapshot = bookingAvailability(request, "2027-03-01", {
      "2027-03-12": { daycare: 1, boarding: 3 }, "2027-03-19": { daycare: 0 }, "2027-03-26": { boarding: 3 },
    }, request.createdAt);
    expect(availabilityCopy(snapshot, 2).rows).toEqual([
      expect.objectContaining({ spots: "1 spot open", fit: "Short by 1", reviewDate: "2027-03-12" }),
      expect.objectContaining({ spots: "Closed or unverified", fit: "Needs review", reviewDate: "2027-03-26" }),
    ]);
  });

  it("links each boarding shortfall to the first affected date and keeps an outage distinct from a full day", () => {
    const snapshot = bookingAvailability({ service: "boarding", first: "2027-03-12", last: "2027-03-15" }, "2027-03-01", {
      "2027-03-12": { shared: 2 }, "2027-03-13": { shared: 0 }, "2027-03-14": { shared: 0 }, "2027-03-15": { boarding: 1 },
    }, request.createdAt);
    const { rows } = availabilityCopy(snapshot, 2);
    expect(rows).toMatchObject([
      { fit: "Fits", reviewDate: null },
      { fit: "Short by 2", reviewDate: "2027-03-13" },
      { fit: "Short by 1", reviewDate: "2027-03-15" },
    ]);
    expect(availabilityCopy(null, 2).rows).toEqual([]);
  });

  it("exports only approved handoff dates with the correct Omaha offsets through daylight saving", () => {
    const file = bookingCalendarFile(request)!;
    expect(file).toContain("DTSTART:20270312T143000Z");
    expect(file).toContain("DTEND:20270312T153000Z");
    expect(file).toContain("DTSTART:20270326T133000Z");
    expect(file).toContain("DTEND:20270326T143000Z");
    expect(file).not.toContain("20270319");
    expect(file).not.toContain(request.email);
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(4);
    expect(file.split("\r\n").every(line => Buffer.byteLength(line) <= 75)).toBe(true);
  });

  it("uses first and last handoffs for boarding with no all-day guest events", () => {
    const file = bookingCalendarFile({ ...request, service: "boarding", visits: undefined, last: "2027-03-15",
      details: { ...details, pickup: "2027-03-15T10:00" } })!;
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(file).toContain("DTSTART:20270315T143000Z");
    expect(file).not.toContain("VALUE=DATE");
  });

  it("authenticates only a scoped calendar link", () => {
    vi.stubEnv("DOG_DEN_ADMIN_ACCESS_KEY", "fixture-calendar-secret");
    const token = bookingCalendarToken(id);
    expect(canDownloadBookingCalendar(id, token)).toBe(true);
    expect(canDownloadBookingCalendar(id, "a".repeat(43))).toBe(false);
    expect(canDownloadBookingCalendar(id.replace(/^3/, "4"), token)).toBe(false);
  });

  it("renders real text and escapes markup in guest-supplied names and notes", () => {
    const title = "Booking Confirmed for <Milo>";
    const rendered = bookingEmail({ title, preview: "Daycare", blocks: [{ heading: "Note", lines: ["First\n<img>"] }],
      action: { label: "Add to Calendar", url: "https://omahadogden.com/a?first=1&last=2" } });
    expect(rendered.html).toContain("Booking Confirmed for &lt;Milo&gt;");
    expect(rendered.html).toMatch(/<h1 style="[^"]*overflow-wrap:anywhere;word-break:break-word;/);
    expect(rendered.html).toContain("First<br>&lt;img&gt;");
    expect(rendered.html).toContain("first=1&amp;last=2");
    expect(rendered.text).toContain(title);
  });
});
