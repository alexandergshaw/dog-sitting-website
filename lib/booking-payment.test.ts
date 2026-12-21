import { describe, expect, it } from "vitest";
import { advanceBookingDate, weeklyVisitDates } from "./availability";
import { dollarAmount, parsePaymentTotal, paymentBlock, suggestedTotal } from "./booking-payment";

const first = "2027-03-12";
const rates = { boarding: 2519, daycare: 2000 };
const visit = { service: "daycare", first, last: first, dogs: 1 } as const;

describe("booking payment", () => {
  it("counts nights across daylight saving time, each dog, and just the selected daycare dates", () => {
    expect(suggestedTotal({ ...visit, service: "boarding", last: "2027-03-15", dogs: 2 }, rates)).toBe(15114);
    expect(suggestedTotal(visit, rates)).toBe(2000);
    expect(suggestedTotal({ ...visit, last: "2027-03-14", dogs: 2 }, rates)).toBe(12000);
    expect(suggestedTotal({ ...visit, last: "2027-03-26", visits: [first, "2027-03-19", "2027-03-26"] }, rates)).toBe(6000);
  });

  it("quotes one week for an ongoing schedule instead of the full availability window", () => {
    const ongoing = [1, 5];
    const visits = weeklyVisitDates(first, advanceBookingDate(first, 55), ongoing);
    const cents = suggestedTotal({ ...visit, last: visits.at(-1)!, visits, ongoing, dogs: 2 }, rates);
    expect(cents).toBe(8000);
    expect(paymentBlock(cents, true)).toMatchObject({ heading: "Weekly Total · $80.00",
      action: { url: expect.stringContaining("amount=80.00&") } });
  });

  it("keeps quote-only, unavailable, invalid and complimentary amounts out of Venmo", () => {
    expect(suggestedTotal(visit, null)).toBeUndefined();
    expect(suggestedTotal(visit, { ...rates, daycare: null })).toBeUndefined();
    expect(suggestedTotal({ ...visit, dogs: 0 }, rates)).toBeUndefined();
    expect(parsePaymentTotal("")).toBeUndefined();
    expect(dollarAmount(undefined)).toBe("");
    for (const input of ["-100", "1e2", "0.005", "Infinity", "1,200", "100000000", "2&note=hi"]) {
      expect(parsePaymentTotal(input)).toBeNull();
    }
    for (const cents of [undefined, NaN, -1, Infinity, 1.5]) expect(paymentBlock(cents, false)).toBeUndefined();
    expect(paymentBlock(0, false)).toEqual({ heading: "Booking Total · $0.00", lines: ["No payment is due."] });
  });

  it("round trips approved dollars as integer cents and uses a fixed recipient", () => {
    for (const cents of [0, 1, 29, 1999, 2000, 100001, 9199990800]) {
      expect(parsePaymentTotal(dollarAmount(cents))).toBe(cents);
    }
    expect(parsePaymentTotal("20")).toBe(2000);
    expect(parsePaymentTotal("12.3")).toBe(1230);
    expect(paymentBlock(100001, false)).toMatchObject({ heading: "Booking Total · $1,000.01", action: {
      label: "Pay with Venmo", url: "https://venmo.com/u/omahadogden?txn=pay&amount=1000.01&note=Omaha%20Dog%20Den",
    } });
  });
});
