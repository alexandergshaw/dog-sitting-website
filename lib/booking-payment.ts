import { stayLength, type BookingStay } from "./availability";
import type { EmailBlock } from "./booking-email-template";
import type { Rates } from "./site-editor";

const venmoHandle = "omahadogden";
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function dollarAmount(cents: number | undefined) {
  return cents === undefined ? "" : (cents / 100).toFixed(2);
}

// Only a suggestion in the private approval form. Boarding rates are starting prices.
export function suggestedTotal(stay: BookingStay & { dogs: number }, rates: Rates | null) {
  const rate = rates?.[stay.service];
  const length = stayLength(stay, stay.first);
  if (rate == null || !Number.isSafeInteger(rate) || rate < 0 || !length) return undefined;
  return (stay.ongoing?.length ?? length) * stay.dogs * rate;
}

// Blank leaves payment for follow-up. Zero explicitly confirms complimentary care.
export function parsePaymentTotal(input: string) {
  if (!input) return undefined;
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(input);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export function paymentBlock(cents: number | undefined, weekly: boolean, revised = false): EmailBlock | undefined {
  if (cents === undefined || !Number.isSafeInteger(cents) || cents < 0) return;
  const heading = (weekly ? "Weekly Total" : "Booking Total") + " · " + usd.format(cents / 100);
  if (!cents) return { heading, lines: ["No payment is due."] };
  // Keep names, dates, booking IDs and calendar tokens out of the third-party URL.
  const url = "https://venmo.com/u/" + venmoHandle + "?txn=pay&amount=" + dollarAmount(cents) +
    "&note=Omaha%20Dog%20Den";
  return {
    heading,
    lines: [
      ...(revised ? ["If you’ve already paid, no further payment is needed."] : []),
      ...(weekly ? ["This payment covers one week of care."] : []),
      "Check the amount and @" + venmoHandle + " before sending.",
    ],
    action: { label: "Pay with Venmo", url, icon: "venmo" },
  };
}
