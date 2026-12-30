import { bookingDateText, bookingDateWithYear, bookingDays, slotsForService, type BookingStay, type DailySlots } from "./availability";
import { omahaTimeZone } from "./booking-details";

export type BookingAvailability = { checkedAt: number; groups: { first: string; last: string; remaining: number | null }[] } | null;

export function bookingAvailability(stay: BookingStay, today: string, slots: Record<string, DailySlots>,
  checkedAt: number): BookingAvailability {
  const groups: NonNullable<BookingAvailability>["groups"] = [];
  for (const date of bookingDays(stay, today)) {
    const remaining = slotsForService(slots[date], stay.service) ?? null;
    const previous = groups.at(-1);
    if (!stay.visits && previous && previous.remaining === remaining) previous.last = date;
    else groups.push({ first: date, last: date, remaining });
  }
  return groups.length ? { checkedAt, groups } : null;
}

const checkedFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: omahaTimeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

export function availabilityCopy(snapshot: BookingAvailability, dogs: number, includeYear = false) {
  if (!snapshot) return {
    caption: "Availability couldn’t be checked. Open the request to check current availability.",
    rows: [],
  };
  const dateText = includeYear ? bookingDateWithYear : bookingDateText;
  return {
    caption: "Checked " + checkedFormat.format(snapshot.checkedAt) + " Omaha time",
    rows: snapshot.groups.map(({ first, last, remaining }) => ({
      dates: dateText(first) + (first === last ? "" : " – " + dateText(last)),
      spots: remaining === null ? "Closed or unverified" : remaining + (remaining === 1 ? " spot open" : " spots open"),
      fit: remaining === null ? "Needs review" : remaining >= dogs ? "Fits" : "Short by " + (dogs - remaining),
      reviewDate: remaining === null || remaining < dogs ? first : null,
    })),
  };
}
