import { afterEach, describe, expect, it, vi } from "vitest";
import { allowedTimes, bookingHandoffMessage, bookingTimeIssue, emptyTimes,
  storeHandoffDraft, takeHandoffDraft, type HandoffDraft } from "./booking-handoff";
import { forgetBookingDetails, readSavedBookingDetails, saveBookingDetails } from "./saved-booking-details";
import type { BookingStay } from "./availability";

function memoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() { return entries.size; },
    clear: () => entries.clear(),
    getItem: key => entries.get(key) ?? null,
    key: index => [...entries.keys()][index] ?? null,
    removeItem: key => { entries.delete(key); },
    setItem: (key, value) => { entries.set(key, value); },
  };
}

const today = "2027-04-01";
const times = { dropoffTime: "07:00", pickupTime: "17:30" };
const milo = { dogName: "Milo", dogWeight: "12.5", crateTrained: "yes" };
const george = { dogName: "George", dogWeight: "60", crateTrained: "no" };
const dates = ["2027-04-06", "2027-04-20"];
const weekly: BookingStay = { service: "daycare", first: dates[0], last: dates[1], visits: dates, dogs: 2 };

afterEach(() => vi.unstubAllGlobals());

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

  it("restores a valid tab draft once, strips email, and discards expired and malformed drafts", () => {
    const storage = memoryStorage();
    vi.stubGlobal("sessionStorage", storage);
    const form = { ...times, email: "guest@example.test" };
    const draft = { channel: "nextdoor", stay: weekly, times: form, dogs: [milo, george] } satisfies HandoffDraft;
    expect(storeHandoffDraft(draft, 1000)).toBe(true);
    const key = storage.key(0)!;
    expect(storage.getItem(key)).not.toContain(form.email);
    expect(takeHandoffDraft(today, 1001)).toEqual({ ...draft, times });
    expect(takeHandoffDraft(today, 1002)).toBeNull();
    storage.setItem(key, JSON.stringify({ ...draft, times: { ...times, dropoffTime: "07:10" }, savedAt: 1000 }));
    expect(takeHandoffDraft(today, 1001)).toEqual({ ...draft, times: { ...times, dropoffTime: "" } });
    storeHandoffDraft(draft, 1000);
    expect(takeHandoffDraft(today, 1000 + 30 * 60_000)).toBeNull();
    storage.setItem(key, JSON.stringify({ ...draft, stay: { ...weekly, visits: {} }, savedAt: 1000 }));
    expect(takeHandoffDraft(today, 1001)).toBeNull();
    vi.stubGlobal("sessionStorage", { setItem: () => { throw new Error("Blocked"); } });
    expect(storeHandoffDraft(draft, 1000)).toBe(false);
  });
});

describe("saved booking details", () => {
  it("keeps saved dogs across stays and stores email only when selected", () => {
    const storage = memoryStorage();
    const first = { dogs: [milo, milo], ...times, email: "guest@example.test" };
    expect(readSavedBookingDetails(storage, 1000)).toBeNull();
    expect(saveBookingDetails(storage, first, false, 1000)).toEqual({ ...first, email: "" });
    const second = { ...first, dogs: [george, milo] };
    expect(saveBookingDetails(storage, second, true, 1001)).toEqual({ ...second, dogs: [george, milo, milo] });
    expect(readSavedBookingDetails(storage, 1002)?.email).toBe(first.email);
    expect(saveBookingDetails(storage, { ...second, email: "" }, undefined, 1003)?.email).toBe(first.email);
    expect(saveBookingDetails(storage, { ...second, email: "" }, true, 1003)?.email).toBe(first.email);
    const blank = { dogs: [], dropoffTime: "", pickupTime: "", email: "" };
    expect(saveBookingDetails(storage, blank, false, 1004)).toEqual({ ...times, dogs: [george, milo, milo], email: "" });
    forgetBookingDetails(storage);
    expect(readSavedBookingDetails(storage, 1005)).toBeNull();
  });

  it("drops expired and malformed data and skips incomplete or invalid fields", () => {
    const storage = memoryStorage();
    expect(saveBookingDetails(storage, { dogs: [{ ...milo, dogWeight: "-1" }], email: "oops",
      dropoffTime: "", pickupTime: "25:00" }, true, 1000)).toBeNull();
    saveBookingDetails(storage, { dogs: [milo], email: "", ...times }, false, 1000);
    const key = storage.key(0)!;
    expect(readSavedBookingDetails(storage, 1000 + 90 * 24 * 60 * 60_000)).toBeNull();
    expect(storage.length).toBe(0);
    storage.setItem(key, "malformed");
    expect(readSavedBookingDetails(storage, 1001)).toBeNull();
  });

  it("keeps prior dogs and quarter-hour times when reading older saved details", () => {
    const storage = memoryStorage();
    saveBookingDetails(storage, { dogs: [milo], email: "", ...times }, false, 1000);
    const key = storage.key(0)!;
    storage.setItem(key, JSON.stringify({ dogs: [milo], email: "", dropoffTime: "07:15", pickupTime: "17:10", savedAt: 1000 }));
    expect(readSavedBookingDetails(storage, 1001)).toEqual({ dogs: [milo], email: "", dropoffTime: "07:15", pickupTime: "" });
  });
});
