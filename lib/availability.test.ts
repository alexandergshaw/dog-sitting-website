import { describe, expect, it } from "vitest";
import { readAvailability } from "./availability";

const today = "2026-12-15";
const now = Date.parse("2026-12-15T18:00:00Z");

describe("published availability counts", () => {
  it("keeps confirmed zero distinct from missing and omits past, invalid and out-of-range dates", () => {
    expect(readAvailability({
      validUntil: "2026-12-15T19:00:00Z",
      openSlots: {
        "2026-12-14": 1,
        "2026-12-15": 0,
        "2026-12-16": 2,
        "2026-12-17": -1,
        "2026-12-18": "2",
        "2027-02-29": 3,
        "2027-03-01": 1,
      },
      customerDetails: { sample: "Excluded" },
    }, today, now)).toEqual({
      slots: { "2026-12-15": 0, "2026-12-16": 2 },
      validUntil: Date.parse("2026-12-15T19:00:00Z"),
    });
  });

  it("fails closed when the source is expired or malformed", () => {
    const empty = { slots: {}, validUntil: null };
    expect(readAvailability({ validUntil: "2026-12-15T17:00:00Z", openSlots: { [today]: 2 } }, today, now)).toEqual(empty);
    expect(readAvailability({ validUntil: "2026-12-15T18:00:00Z", openSlots: { [today]: 2 } }, today, now)).toEqual(empty);
    expect(readAvailability({ validUntil: "2026-12-15T19:00:00", openSlots: { [today]: 2 } }, today, now)).toEqual(empty);
    expect(readAvailability({ validUntil: "2027-02-30T00:00:00Z", openSlots: { [today]: 2 } }, today, now)).toEqual(empty);
    expect(readAvailability({ validUntil: "2026-12-15T19:00:00Z", openSlots: [2, 1] }, today, now)).toEqual(empty);
    expect(readAvailability(null, today, now)).toEqual(empty);
  });
});
