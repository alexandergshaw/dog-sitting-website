import { describe, expect, it } from "vitest";
import { dateGuidance } from "./booking-date-check";
import { stayLength, type BookingStay } from "./availability";

const today = "2027-01-01";
const stay: BookingStay = { service: "boarding", first: "2027-01-30", last: "2027-02-01", dogs: 2 };

describe("guest date guidance", () => {
  const prompt = (selection: BookingStay) => dateGuidance(selection, today, Boolean(selection.visits),
    Boolean(selection.ongoing), selection.ongoing?.length ?? 1, stayLength(selection, today));

  it.each([
    ["boarding", "", "", "Choose a drop-off date."],
    ["daycare", "", "", "Choose a day or the first day of a stay."],
    ["daycare", "2026-01-01", "2026-01-02", "Choose today or a future date."],
    ["daycare", stay.first, "", "Choose an end date."],
    ["daycare", stay.first, "2027-01-29", "Choose an end date on or after the first day."],
    ["daycare", stay.first, stay.first, "One day selected. Pick an end date for a longer stay."],
    ["daycare", stay.first, stay.last, "3 days selected."],
    ["boarding", "2040-02-29", "2040-03-01", "1 night selected."],
    ["boarding", stay.first, stay.last, "2 nights selected."],
  ] as const)("uses only %s dates %s to %s", (service, first, last, guidance) => {
    for (const dogs of [1, 3, 4]) {
      expect(prompt({ first, last, service, dogs })).toBe(guidance);
    }
  });

  it("counts the requested visits across a month boundary without implying availability", () => {
    const series = { ...stay, service: "daycare" as const, dogs: 4 };
    expect(prompt({ ...series, visits: [stay.first, stay.last] })).toBe("2 visits selected.");
    expect(prompt({ ...series, visits: [stay.first, "2027-01-31", stay.last] })).toBe("3 visits selected.");
    expect(dateGuidance(series, today, true, true, 1, 8)).toBe("Repeats weekly until cancelled.");
  });

  it("explains the next date to select and invalid typed or weekly ranges", () => {
    const hint = (last: string, weekly = false, days = 0) =>
      dateGuidance({ ...stay, last, service: weekly ? "daycare" : "boarding" }, today, weekly, false, days, null);
    expect(hint("")).toContain("pickup date");
    expect(hint(stay.first)).toContain("after");
    expect(hint("2027-01-28")).toContain("after");
    expect(prompt({ ...stay, last: "2027-06-01" })).toBe("122 nights selected.");
    expect(hint(stay.last, true)).toContain("Repeat On");
    expect(hint(stay.last, true, 1)).toContain("two visits");
    expect(hint("2027-06-01", true, 1)).toContain("two visits");
  });
});
